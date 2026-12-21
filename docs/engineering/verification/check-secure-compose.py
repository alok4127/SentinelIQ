"""Render the secure deployment with non-secret placeholders and no engine access."""
import json
import os
from pathlib import Path
import secrets
import subprocess

root = Path(__file__).resolve().parents[3]
env = dict(os.environ, POSTGRES_PASSWORD=secrets.token_hex(20), SENTINELIQ_DB_APP_USER='app_test',
           SENTINELIQ_PUBLIC_ORIGIN='https://localhost:8443', SENTINELIQ_BACKUP_USER='backup_test',
           SENTINELIQ_KAFKA_SUPER_USERS='User:CN=broker;User:CN=bootstrap')
for name in ('REDIS_SECRETS REDIS_CLIENT_SECRETS KAFKA_CLIENT_SECRETS KAFKA_BROKER_SECRETS '
             'DB_CLIENT_SECRETS CLIENT_GRANTS SERVER_CHAIN SERVER_KEY CLIENT_CA BACKUP_DIR BACKUP_PGPASS').split():
    env['SENTINELIQ_' + name] = str(root / '.example-secrets' / name)
config = json.loads(subprocess.check_output(['docker','compose','-p','siqcheck','-f','docker-compose.yml',
    '-f','docker-compose.secure.yml','-f','docker-compose.backup.yml','--profile','backup','config','--format','json'],
    cwd=root,env=env))
s = config['services']
for name, nets in dict(postgres=['storage'],redis=['probe'],kafka=['broker'],frontend=['edge'],
                       backend=['storage','broker','probe','edge'],backup=['storage']).items():
    if set(s[name]['networks']) != set(nets) or 'no-new-privileges:true' not in s[name]['security_opt']:
        raise ValueError('Invalid isolation for ' + name)
    if name != 'frontend' and s[name].get('ports'):
        raise ValueError('Exposed internal port on ' + name)
ports = s['frontend']['ports']
if len(ports) != 1 or ports[0]['host_ip'] != '127.0.0.1' or ports[0]['target'] != 8443:
    raise ValueError('Unexpected TLS ingress')
for name in ('storage','broker','probe'):
    if not config['networks'][name].get('internal'):
        raise ValueError('Unexpected network exposure')
app, broker = s['backend']['environment'], s['kafka']['environment']
redis = s['redis']['command']
if (app.get('SPRING_DATASOURCE_PASSWORD') or app['SPRING_DATASOURCE_USERNAME'] != 'app_test'
    or app['SPRING_PROFILES_ACTIVE'] != 'prod' or app['SPRING_KAFKA_SECURITY_PROTOCOL'] != 'SSL'
    or broker['KAFKA_SSL_CLIENT_AUTH'] != 'required' or 'PLAINTEXT' in broker['KAFKA_LISTENER_SECURITY_PROTOCOL_MAP']
    or broker['KAFKA_ALLOW_EVERYONE_IF_NO_ACL_FOUND'] != 'false' or app['SENTINELIQ_REDIS_TLS'] != 'true'
    or redis[redis.index('--port')+1] != '0' or '--aclfile' not in redis or '--tls-port' not in redis
    or not s['backend']['read_only'] or s['backup']['environment']['PGUSER'] != 'backup_test'):
    raise ValueError('Unsafe deployment configuration')
print('PASS isolated networks, private ports, mTLS ingress configuration, Redis ACL and broker TLS settings')
