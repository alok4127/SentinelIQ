# Read-only inspection. This command never starts Java or opens a database.
param([Parameter(Mandatory=$true)][string]$Path,[string]$BuildRoot)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Path).Path)
try {
    $prefix = 'BOOT-INF/classes/'
    $required = @(
        'application.yml', 'application-compose-local.yml', 'application-prod.yml', 'static/index.html',
        'db/migration/V1__init_schema.sql', 'db/migration/V2__event_outbox.sql',
        'db/migration/V3__service_anomaly_pagination.sql', 'db/migration/V4__investigation_lookup.sql',
        'io/sentineliq/application/service/IngestionWriteHealthIndicator.class',
        'io/sentineliq/application/service/IncidentIntelligence.class',
        'io/sentineliq/config/access/AccessController.class', 'io/sentineliq/config/access/ProductionAccessConfig.class',
        'io/sentineliq/config/access/RequiresAccess.class', 'io/sentineliq/config/access/CertificateAccess.class'
    )
    $missing = @($required | Where-Object { !$archive.GetEntry($prefix + $_) })
    if ($missing.Count) { throw ("Packaged artifact is incomplete for this workspace. Missing " + ($missing -join ', ')) }
    $reader = [IO.StreamReader]::new($archive.GetEntry($prefix + 'static/index.html').Open())
    try { $html = $reader.ReadToEnd() } finally { $reader.Dispose() }
    $assets = [regex]::Matches($html, '(?:src|href)="(/assets/[^"]+)"')
    if (!$assets.Count) { throw 'Bundled console has no production asset references' }
    foreach ($asset in $assets) {
        if (!$archive.GetEntry($prefix + 'static' + $asset.Groups[1].Value)) { throw "Missing console asset $($asset.Groups[1].Value)" }
    }
    if ($BuildRoot) {
        $module = (Resolve-Path -LiteralPath $BuildRoot).Path
        $classes = Join-Path $module 'target/classes'
        $source = Join-Path $module 'src/main/java'
        $resources = Join-Path $module 'src/main/resources'
        $console = (Resolve-Path -LiteralPath "$module/../frontend/dist").Path
        function Assert-EntryBytes($file, [string]$entryName) {
            $entry = $archive.GetEntry($entryName)
            if (!$entry) { throw "Missing $entryName" }
            $stream = $entry.Open()
            try { $actual = (Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash }
            finally { $stream.Dispose() }
            if ($actual -ne (Get-FileHash -LiteralPath $file.FullName).Hash) { throw "Content mismatch for $entryName" }
        }
        Assert-EntryBytes (Get-Item "$module/pom.xml") 'META-INF/maven/io.sentineliq/sentineliq-backend/pom.xml'
        foreach ($tree in @($classes,$resources,$console)) {
            $entryPrefix = $prefix
            if ($tree -eq $console) { $entryPrefix += 'static/' }
            foreach ($file in Get-ChildItem -LiteralPath $tree -Recurse -File) {
                $relative = $file.FullName.Substring($tree.Length+1).Replace('\','/')
                Assert-EntryBytes $file ($entryPrefix+$relative)
            }
        }
        foreach ($file in Get-ChildItem -LiteralPath $source -Recurse -Filter '*.java' -File) {
            $name = [IO.Path]::ChangeExtension($file.FullName.Substring($source.Length+1),'class').Replace('\','/')
            if (!$archive.GetEntry($prefix+$name)) { throw "Missing class for $name" }
        }
    }
    Write-Output 'Required application classes, migrations and console assets are present.'
} finally { $archive.Dispose() }
