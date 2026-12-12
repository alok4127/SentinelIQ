# Run in Windows PowerShell 5.1 on the approved test machine, from project root.
[CmdletBinding(DefaultParameterSetName='Local')]
param([Parameter(ParameterSetName='Build')][switch]$BuildOnly,
      [Parameter(Mandatory=$true,ParameterSetName='Secure')][string]$TlsDirectory)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$run = (New-Item -Type Directory -Path (Join-Path $env:TEMP ("sentinel-http-" + [guid]::NewGuid()))).FullName
Start-Transcript -Path "$run/verification.txt"
try {
Write-Host "Evidence directory: $run"
if (Get-ChildItem Env: | Where-Object Name -match '^(SPRING_|SENTINELIQ_|PORT$)') { throw 'Expected default local environment' }
if ($TlsDirectory) {
    if (!(Test-Path -LiteralPath $TlsDirectory -PathType Container)) { throw 'Missing TLS credential directory. No HTTP response was received.' }
    $TlsDirectory = (Resolve-Path -LiteralPath $TlsDirectory).Path
    foreach ($file in 'server.pem','server-key.pem','server-ca.pem','client-ca.pem','grants.json','reader.pem','reader-key.pem','producer.pem','producer-key.pem','operator.pem','operator-key.pem') {
        if (!(Test-Path -LiteralPath (Join-Path $TlsDirectory $file) -PathType Leaf)) { throw "Missing TLS fixture: $file. No HTTP response was received." }
    }
    $null = Get-Command python
}
if (!(Test-Path backend/pom.xml) -or !(Test-Path frontend/dist/index.html)) { throw 'Expected project root with built frontend' }
if ((Test-Path .mvn) -or (Test-Path backend/.mvn)) { throw 'Review added Maven project configuration before staging this single-module build' }
if ($PSVersionTable.PSEdition -ne 'Desktop' -or $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1) { throw 'Use Windows PowerShell 5.1' }
Copy-Item -LiteralPath $PSCommandPath -Destination "$run/procedure.ps1"
foreach ($helper in 'check-package.ps1','packaged-https-request.py','GracefulGateStop.java') {
    Copy-Item -LiteralPath "$root/docs/engineering/verification/$helper" -Destination $run
}
# Build exactly the current module inputs in a new tree. Never reuse or clean the workspace target.
$stage = (New-Item -ItemType Directory -Path "$run/source").FullName
$module = (New-Item -ItemType Directory -Path "$stage/backend").FullName
$null = New-Item -ItemType Directory -Path "$stage/frontend"
Copy-Item -LiteralPath "$root/backend/pom.xml" -Destination $module
Copy-Item -LiteralPath "$root/backend/src" -Destination $module -Recurse
Copy-Item -LiteralPath "$root/frontend/dist" -Destination "$stage/frontend" -Recurse
$inputs = @(Get-Item "$module/pom.xml") + @(Get-ChildItem "$module/src","$stage/frontend/dist" -Recurse -File)
$inputs | ForEach-Object {
    $relative = $_.FullName.Substring($stage.Length + 1)
    $hash = (Get-FileHash -LiteralPath $_.FullName).Hash
    if ($hash -ne (Get-FileHash -LiteralPath (Join-Path $root $relative)).Hash) { throw "Source changed during staging: $relative" }
    [pscustomobject]@{path=$relative; sha256=$hash}
} | Export-Csv -NoTypeInformation -Path "$run/build-inputs.csv"
Push-Location $module
try {
    Write-Host "Working directory: $module. Running mvn.cmd -B -ntp verify"
    # From source/backend, the two fixed relative destinations are inside this run.
    # Native redirection keeps stderr separate from PowerShell 5.1's error stream.
    & $env:ComSpec /c 'mvn.cmd -B -ntp verify 1>..\..\maven.stdout.log 2>..\..\maven.stderr.log'
    $code = $LASTEXITCODE
    Set-Content -LiteralPath "$run/maven-exit.txt" -Value $code -Encoding ascii
    & {
        foreach ($channel in 'stdout','stderr') {
            "Maven $channel"
            Get-Content -LiteralPath "$run/maven.$channel.log" -Encoding Oem
        }
        "Maven exit=$code"
    } | Tee-Object -FilePath "$run/maven.log" | ForEach-Object { Write-Host $_ }
    if (Test-Path target/surefire-reports) { Copy-Item -LiteralPath target/surefire-reports -Destination "$run/surefire" -Recurse }
    if ($code -ne 0) { throw "Maven verify failed (exit $code). See $run/maven.log and available reports" }
    $reports = @(Get-ChildItem "$run/surefire/TEST-*.xml")
    foreach ($test in Get-ChildItem src/test/java -Recurse -Filter '*Test.java') {
        if (!($reports | Where-Object Name -like "TEST-*.$($test.BaseName).xml")) { throw "Missing fresh result for $($test.BaseName)" }
    }
    if (!$reports.Count) { throw 'Missing fresh Surefire results' }
    foreach ($report in $reports) {
        $suite = ([xml](Get-Content -LiteralPath $report.FullName -Raw)).testsuite
        if ([int]$suite.tests -lt 1 -or [int]$suite.skipped -or [int]$suite.failures -or [int]$suite.errors) { throw "Incomplete suite: $report" }
    }
} finally { Pop-Location }
$jar = (Resolve-Path "$module/target/sentineliq-backend-1.0.0.jar").Path
& (Join-Path $root 'docs/engineering/verification/check-package.ps1') -Path $jar -BuildRoot $module
$entries = @(jar tf $jar)
Write-Host "jar tf exit=$LASTEXITCODE"
if ($LASTEXITCODE -ne 0 -or 'BOOT-INF/classes/io/sentineliq/application/service/IngestionWriteHealthIndicator.class' -notin $entries) { throw 'Invalid or stale JAR' }
$entries | Set-Content -LiteralPath "$run/artifact-entries.txt" -Encoding UTF8
$hash = (Get-FileHash $jar).Hash
Write-Host "Packaged SHA256=$hash"
$drivers = @($entries | Where-Object { $_ -match '^BOOT-INF/lib/h2-[0-9][^/]*\.jar$' })
if ($drivers.Count -ne 1) { throw 'Expected one packaged H2 driver' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($jar)
try {
    $h2 = Join-Path $run 'packaged-h2.jar'
    [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry($drivers[0]), $h2)
} finally { $archive.Dispose() }
Write-Host "Database inspector uses $($drivers[0]) SHA256=$((Get-FileHash $h2).Hash)"
@{jar=$jar; sha256=$hash; h2=$h2; h2Sha256=(Get-FileHash $h2).Hash; command='mvn.cmd -B -ntp verify'; exitCode=$code} | ConvertTo-Json | Set-Content "$run/build.json" -Encoding UTF8
if ($BuildOnly) { Write-Host "Verified build evidence: $run/build.json"; return }
Set-Location -LiteralPath $run
@'
import java.nio.file.*;
class VerifyPath { public static void main(String[] args) throws Exception {
    Path dir=Files.createDirectory(Path.of("data"));
    Path marker=Files.createFile(dir.resolve("marker"));
    if (!Files.isWritable(dir) || !Files.isWritable(marker)) throw new IllegalStateException("Not writable");
    System.out.println(dir.toRealPath());
}}
'@ | Set-Content VerifyPath.java -Encoding ascii
java VerifyPath.java
"JVM writability exit=$LASTEXITCODE"
if ($LASTEXITCODE -ne 0) { throw 'Stop before startup' }
$url='jdbc:h2:file:./data/sentineliq;WRITE_DELAY=0;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE'
$id='gate-'+[guid]::NewGuid().ToString('N')
$svc='service-'+$id
$event=@{eventId=$id; service=$svc; source='verification'; occurredAt=[DateTime]::UtcNow.ToString('o'); environment='test'; schemaVersion='1.0'; eventType='http_request'; severity='INFO'; message="controlled $id"; attributes=@{httpStatus=200;latencyMs=12}}
$body=@{events=@($event)} | ConvertTo-Json -Depth 6 -Compress
$script:requestNumber=0
function Invoke-GateHttps([string]$identity,[string]$path,[int[]]$expected,[switch]$PostBody) {
    $script:requestNumber++
    $evidence = Join-Path $run ("https-{0:d3}-{1}.json" -f $script:requestNumber,$identity)
    $requestArgs = @(("$root/docs/engineering/verification/packaged-https-request.py"),([uri]$base).Port,$path,$identity,$TlsDirectory,$evidence)
    if ($PostBody) { $requestArgs += @('--body',"$run/request.json") }
    & python @requestArgs
    $code=$LASTEXITCODE
    Write-Host "$identity $path request helper exit=$code evidence=$evidence"
    if ($code -ne 0) { throw "HTTPS request helper exited $code. See $evidence and verification.txt" }
    $response = Get-Content -LiteralPath $evidence -Encoding UTF8 -Raw | ConvertFrom-Json
    if ($identity -eq 'anonymous') {
        if ($null -ne $response.status -or $response.tlsReason -notin 'TLSV13_ALERT_CERTIFICATE_REQUIRED','SSLV3_ALERT_BAD_CERTIFICATE','SSLV3_ALERT_HANDSHAKE_FAILURE') { throw "Missing conclusive client-certificate rejection. See $evidence" }
    } elseif ($response.error -or $null -eq $response.status -or [int]$response.status -notin $expected) { throw "Unexpected HTTP result. See $evidence" }
    if ($response.status -eq 403 -and ($response.body | ConvertFrom-Json).code -cne 'ACCESS_DENIED') { throw "Unexpected denial response. See $evidence" }
    return $response
}
function Start-Gate([string]$phase) {
    $script:app=$null
    $script:base=$null
    if ((Get-FileHash $jar).Hash -ne $hash) { throw 'Packaged artifact changed' }
    $opts=@('-jar',('"'+$jar+'"'),'--server.address=127.0.0.1','--server.port=0','--management.endpoints.web.exposure.include=health,flyway,shutdown','--management.endpoint.shutdown.access=unrestricted')
    if ($TlsDirectory) {
        $script:childToken=[guid]::NewGuid().ToString('N')
        $opts=@("-Dsentineliq.gate.id=$childToken",'-jar',('"'+$jar+'"'),'--spring.profiles.active=prod','--server.address=127.0.0.1','--server.port=0',
            '--spring.application.admin.enabled=true','--management.server.port=-1','--sentineliq.kafka.enabled=false',
            "--spring.datasource.url=$url",'--spring.datasource.driver-class-name=org.h2.Driver','--spring.datasource.username=sa','--spring.datasource.password=',
            '--sentineliq.security.origin=https://127.0.0.1','--sentineliq.cors.allowed-origins=https://127.0.0.1',
            ('"--sentineliq.security.grants-file='+(Join-Path $TlsDirectory 'grants.json')+'"'))
        foreach ($setting in @{'certificate'='server.pem';'certificate-private-key'='server-key.pem';'trust-certificate'='client-ca.pem'}.GetEnumerator()) {
            $location=([uri](Join-Path $TlsDirectory $setting.Value)).AbsoluteUri
            $opts+="--server.ssl.$($setting.Key)=$location"
        }
    }
    if ($phase -eq 'pending') { $opts+='--sentineliq.outbox.initial-delay-ms=3600000' }
    $log="$run/$phase.log"
    $script:app=Start-Process java -ArgumentList $opts -WorkingDirectory $run -WindowStyle Hidden -PassThru -RedirectStandardOutput $log -RedirectStandardError "$run/$phase.err"
    $null=$app.Handle
    Write-Host "Started PID=$($app.Id) phase=$phase directory=$run java $($opts -join ' ')"
    $deadline=(Get-Date).AddSeconds(90)
    do {
        if ($app.HasExited) { throw "Startup exited $($app.ExitCode)" }
        $lines=Get-Content -LiteralPath $log -Raw
        if ($lines -match 'Tomcat started on port (\d+)') {
            $actualPort=$Matches[1]
            $scheme=if ($TlsDirectory) { 'https' } else { 'http' }
            $script:base="${scheme}://127.0.0.1:$actualPort"
        }
        if ($base -and $lines -match 'Started SentinelIqApplication') { break }
        Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $deadline)
    $expectedProfile=if ($TlsDirectory) { 'prod' } else { 'local' }
    $profileMessage='profile is active: "'+$expectedProfile+'"'
    if ($lines -notmatch 'Started SentinelIqApplication' -or $lines -notmatch $profileMessage -or !$base) { throw "Check startup and profile in $log" }
    if (!(Test-Path "$run/data/sentineliq.mv.db")) { throw 'Unexpected database location' }
}
function Check-Gate([string]$phase) {
    if ($TlsDirectory) {
        $health=(Invoke-GateHttps operator '/api/system/health' 200).body | ConvertFrom-Json
    } else { $health=Invoke-RestMethod -TimeoutSec 15 "$base/api/system/health" }
    $health | ConvertTo-Json -Depth 8 | Out-File "$run/$phase-health.json"
    $health.metrics | ConvertTo-Json
    if ($health.metrics.databaseWriteReady -ne $true -or $health.metrics.databaseType -ne 'H2') { throw 'H2 write readiness failed' }
    if ($TlsDirectory) {
        $access=(Invoke-GateHttps reader '/api/access' 200).body | ConvertFrom-Json
        if ($access.mode -ne 'certificate' -or $access.subject -cne 'gate-reader' -or @($access.permissions).Count -ne 1 -or $access.permissions[0] -ne 'READ') { throw 'Reader identity or permissions mismatch' }
        $null=Invoke-GateHttps reader '/api/system/health' 403
        $null=Invoke-GateHttps producer '/api/access' 403
        $null=Invoke-GateHttps reader "/api/incidents/$id/acknowledge" 403 -PostBody
        $null=Invoke-GateHttps reader "/api/incidents/$id/resolve" 403 -PostBody
        $null=Invoke-GateHttps reader '/api/ingest/events' 403 -PostBody
        $null=Invoke-GateHttps anonymous '/api/access' @()
        return
    }
    $flyway=Invoke-RestMethod -TimeoutSec 15 "$base/actuator/flyway"
    $flyway | ConvertTo-Json -Depth 16 | Out-File "$run/$phase-flyway.json"
    $migrations=@(foreach ($ctx in $flyway.contexts.PSObject.Properties) { foreach ($bean in $ctx.Value.flywayBeans.PSObject.Properties) { $bean.Value.migrations } })
    foreach ($v in '1','2','3','4') { if (!($migrations | Where-Object { $_.version -eq $v -and $_.state -eq 'SUCCESS' })) { throw "Migration $v missing" } }
}
function Stop-Gate {
    if (!$app) { return }
    if ($app.HasExited) { throw "Unexpected child exit PID=$($app.Id) exit=$($app.ExitCode); see phase logs" }
    if (!$base) { throw "Startup incomplete. Inspect only this run's PID $($app.Id), directory $run and logs; no shutdown URL confirmed." }
    $port=([uri]$base).Port
    if (!(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $port -State Listen | Where-Object OwningProcess -eq $app.Id)) {
        throw "Cannot confirm listener ownership for PID $($app.Id); stop for operator review"
    }
    if ($TlsDirectory) {
        & java --add-modules jdk.attach "$root/docs/engineering/verification/GracefulGateStop.java" $app.Id $childToken
        $stopCode=$LASTEXITCODE
        Write-Host "Owner-local graceful shutdown helper exit=$stopCode"
        if ($stopCode -ne 0) { throw 'Graceful shutdown not confirmed. Preserve logs for operator review' }
    } else { Invoke-RestMethod -TimeoutSec 15 -Method Post "$base/actuator/shutdown" }
    if (!$app.WaitForExit(90000)) { throw 'Incomplete graceful stop; do not open database' }
    "java exit=$($app.ExitCode)"
    if ($app.ExitCode -ne 0) { throw 'Unclean exit' }
}
function Write-PhaseFailure([string]$phase,[string]$kind,[System.Management.Automation.ErrorRecord]$record) {
    $detail = @("$phase $kind failure", $record.Exception.ToString(), $record.InvocationInfo.PositionMessage, $record.ScriptStackTrace)
    $detail | Set-Content -LiteralPath "$run/$phase-$kind-error.txt" -Encoding UTF8
    $detail | ForEach-Object { Write-Host $_ }
}
function Invoke-GatePhase([string]$phase,[scriptblock]$checks) {
    $primaryFailure = $null
    try {
        Start-Gate $phase
        Check-Gate $phase
        & $checks
    } catch {
        $primaryFailure = $_
        Write-PhaseFailure $phase 'primary' $primaryFailure
        throw
    } finally {
        try { Stop-Gate } catch {
            Write-PhaseFailure $phase 'shutdown' $_
            if ($null -eq $primaryFailure) { throw }
        }
    }
}
function Read-Gate([string]$sql) {
    if (!$app.HasExited -or !(Test-Path "$run/data/sentineliq.mv.db")) { throw 'Inspection requires a closed disposable database' }
    Write-Host "SQL: $sql"
    $rows=& java -cp $h2 org.h2.tools.Shell -url $url -user sa -password '""' -list -sql $sql
    $code=$LASTEXITCODE
    Write-Host ($rows -join [Environment]::NewLine) "SQL shell exit=$code"
    if ($rows -match '^Error:') { throw 'SQL shell reported an error' }
    $line=@($rows | Where-Object { $_ -match '^v\s*:' })
    if ($code -ne 0 -or $line.Count -ne 1) { throw "Expected one result for $sql" }
    return ($line[0] -replace '^v\s*:\s*','')
}
function Check-Count([string]$from,[int]$expected) {
    $actual=Read-Gate "select count(*) as v from $from"
    if ($actual -notmatch '^[0-9]+$' -or [long]$actual -ne $expected) { throw "Count mismatch: $from" }
}
function Submit-Gate([int]$accepted,[int]$duplicates) {
    $label=if ($duplicates) { 'duplicate' } else { 'accepted' }
    if ($TlsDirectory) {
        $result=Invoke-GateHttps producer '/api/ingest/events' 200 -PostBody
        $r=@{StatusCode=$result.status;Content=$result.body}
    } else {
        try {
            $r=Invoke-WebRequest -TimeoutSec 15 -UseBasicParsing -Method Post -Uri "$base/api/ingest/events" -ContentType 'application/json' -Body $body
        } catch {
            $failure=$_
            $response=$failure.Exception.Response
            $content=$failure.ErrorDetails.Message
            if ($response -and !$content) {
                $reader=New-Object IO.StreamReader($response.GetResponseStream())
                try { $content=$reader.ReadToEnd() } finally { $reader.Dispose() }
            }
            "POST $base/api/ingest/events status=$([int]$response.StatusCode) error=$failure body=$content" | Out-File "$run/$label-http.txt"
            throw
        }
    }
    "POST $base/api/ingest/events HTTP $($r.StatusCode) $($r.Content)" | Tee-Object "$run/$label-http.txt"
    $j=$r.Content | ConvertFrom-Json
    if ($accepted -eq 1 -and (@($j.eventIds).Count -ne 1 -or $j.eventIds[0] -cne $id -or $j.status -ne 'SUCCESS')) { throw 'Acceptance identity mismatch' }
    if ($duplicates -eq 1 -and ($j.eventIds.Count -ne 0 -or $j.status -ne 'NO_NEW_EVENTS')) { throw 'Unexpected duplicate identity or status' }
    if ($r.StatusCode -ne 200 -or $j.accepted -ne $accepted -or $j.duplicates -ne $duplicates -or $j.rejected -ne 0) { throw 'Unexpected HTTP response' }
}
$body | Set-Content request.json -Encoding UTF8
Invoke-GatePhase pending {
    if ($TlsDirectory) {
        Submit-Gate 1 0
    } else {
        $stream=Start-Process curl.exe -ArgumentList @('-fsSN','--max-time','12',"$base/api/stream") -WindowStyle Hidden -PassThru -RedirectStandardOutput "$run/pending.sse" -RedirectStandardError "$run/pending-sse.err"
        $null=$stream.Handle
        $deadline=(Get-Date).AddSeconds(8)
        while (!(Select-String -Path pending.sse -Pattern 'event:\s*CONNECTED' -Quiet)) {
            if ((Get-Date) -gt $deadline) { throw 'Missing SSE greeting' }
            Start-Sleep -Milliseconds 100
        }
        Submit-Gate 1 0
        $stream.WaitForExit()
        "curl exit=$($stream.ExitCode) (28 means capture timed out)"
        if ($stream.ExitCode -notin 0,28) { throw 'SSE capture failed' }
        $frames=(Get-Content -Raw pending.sse) -split '\r?\n\r?\n'
        $deliveries=@(foreach ($frame in $frames) {
            if ($frame -match '(?m)^event: *EVENT_INGESTED *\r?$' -and $frame -match '(?m)^data: *(.*)$') {
                $notice=$Matches[1] | ConvertFrom-Json
                if ($notice.eventId -ceq $id -and $notice.payload.service -ceq $svc) { $notice }
            }
        })
        if ($deliveries.Count -ne 1) { throw 'Expected one matching ingestion frame' }
    }
}
if ($TlsDirectory) {
    Check-Count "flyway_schema_history where success=false" 0
    Check-Count "flyway_schema_history where version is not null and success=true" 4
    foreach ($v in '1','2','3','4') { Check-Count "flyway_schema_history where version='$v' and success=true" 1 }
}
Check-Count "processing_records where event_id='$id' and stage='INGESTED' and status='SUCCESS'" 1
Check-Count "events where event_id='$id'" 0
$raw=(Read-Gate "select payload as v from event_outbox where event_id='$id' and kind='RAW' and completed=false") | ConvertFrom-Json
foreach ($k in 'eventId','service','source','environment','message','severity','eventType','schemaVersion') {
    if ($raw.$k -cne $event[$k]) { throw "Raw field mismatch: $k" }
}
if (([datetimeoffset]$raw.occurredAt) -ne ([datetimeoffset]$event.occurredAt) -or !$raw.receivedAt -or $raw.attributes.httpStatus -ne 200 -or $raw.attributes.latencyMs -ne 12) { throw 'Raw timestamps or attributes mismatch' }
Invoke-GatePhase recovery {
    $deadline=(Get-Date).AddSeconds(60)
    $row=$null
    do {
        if ($TlsDirectory) {
            $response=Invoke-GateHttps reader "/api/events/$id" @(200,404)
            if ($response.status -eq 200) { $row=$response.body | ConvertFrom-Json }
        } else {
            try { $row=Invoke-RestMethod -TimeoutSec 15 "$base/api/events/$id" } catch { if ($_.Exception.Response.StatusCode.value__ -ne 404) { throw } }
        }
        if (!$row) { Start-Sleep -Milliseconds 200 }
    } while (!$row -and (Get-Date) -lt $deadline)
    if ($row.eventId -ne $id -or $row.service -ne $svc) { throw 'Automatic processing missing' }
    $row | ConvertTo-Json -Depth 8 | Out-File recovered-event.json
    Submit-Gate 0 1
    if ($TlsDirectory) {
        $incidents=(Invoke-GateHttps reader "/api/incidents?service=$svc" 200).body | ConvertFrom-Json
    } else { $incidents=Invoke-RestMethod -TimeoutSec 15 "$base/api/incidents?service=$svc" }
    "Service incident count=$($incidents.totalElements)"
    if ($incidents.totalElements -ne 0) { throw 'Unexpected incident' }
}
if ($TlsDirectory) {
    Check-Count "flyway_schema_history where success=false" 0
    Check-Count "flyway_schema_history where version is not null and success=true" 4
    foreach ($v in '1','2','3','4') { Check-Count "flyway_schema_history where version='$v' and success=true" 1 }
}
Check-Count "events where event_id='$id'" 1
Check-Count "events where event_id='$id' and normalized=true" 1
Check-Count "processing_records where event_id='$id' and stage='INGESTED' and status='SUCCESS'" 1
Check-Count "processing_records where event_id='$id' and stage='NORMALIZED' and status='SUCCESS'" 1
Check-Count "event_outbox where event_id='$id' and completed=false" 0
$mode=if ($TlsDirectory) { "prod-mtls" } else { "local-http" }
"PASS mode=$mode event=$id jar=$hash" | Set-Content "$run/PASS.txt"
} catch {
    $gateError = $_ | Out-String
    $gateError | Out-File "$run/incomplete.txt"
    Write-Host $gateError
    throw
} finally {
    Set-Location -LiteralPath $root
    Stop-Transcript
}
