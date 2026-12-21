import com.sun.tools.attach.VirtualMachine;
import javax.management.ObjectName;
import javax.management.remote.JMXConnectorFactory;
import javax.management.remote.JMXServiceURL;

/** Owner-only local JDK attach for an isolated test JVM. No remote management port. */
class GracefulGateStop {
    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("Expected child PID and run identity");
        var vm = VirtualMachine.attach(args[0]);
        String address;
        try {
            if (!args[1].equals(vm.getSystemProperties().getProperty("sentineliq.gate.id"))) {
                throw new IllegalStateException("JVM does not belong to this gate");
            }
            address = vm.startLocalManagementAgent();
        } finally {
            vm.detach();
        }
        var child = ProcessHandle.of(Long.parseLong(args[0])).orElseThrow();
        boolean shutdownRequested = false;
        try (var connection = JMXConnectorFactory.connect(new JMXServiceURL(address))) {
            var server = connection.getMBeanServerConnection();
            var admin = new ObjectName("org.springframework.boot:type=Admin,name=SpringApplication");
            String identity = (String) server.invoke(admin, "getProperty", new Object[]{"sentineliq.gate.id"},
                    new String[]{"java.lang.String"});
            if (!args[1].equals(identity)) throw new IllegalStateException("Application identity changed");
            shutdownRequested = true;
            server.invoke(admin, "shutdown", new Object[0], new String[0]);
        } catch (java.io.IOException disconnected) {
            // The owned JVM may close RMI before the shutdown reply arrives.
            // The parent also requires a zero exit status from that exact child.
            if (!shutdownRequested) throw disconnected;
            try {
                child.onExit().get(15, java.util.concurrent.TimeUnit.SECONDS);
            } catch (java.util.concurrent.TimeoutException stillRunning) {
                throw disconnected;
            }
        }
    }
}
