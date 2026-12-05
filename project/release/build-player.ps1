[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$web = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../web')).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (-not [IO.File]::Exists($compiler)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'
}
if (-not [IO.File]::Exists($compiler)) {
    throw 'The Windows .NET Framework 4.x C# compiler is required.'
}

$pnpm = (Get-Command pnpm.cmd -CommandType Application -ErrorAction Stop).Source
& $pnpm --dir $web run build
if ($LASTEXITCODE -ne 0) { throw 'Web build failed.' }

$dist = Join-Path $web 'dist'
$index = [IO.File]::ReadAllText((Join-Path $dist 'index.html'))
if ($index -notmatch '<html\b[^>]*\bdata-campus-tour\b') {
    throw 'The bundled index.html must be the public campus tour.'
}

$outputDir = [IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot 'out')).FullName
$output = Join-Path $outputDir 'Rainline-Zhuoyue-Campus-Tour.exe'
$buildId = [Guid]::NewGuid().ToString('N')
$archive = Join-Path ([IO.Path]::GetTempPath()) ("rainline-tour-$buildId.zip")
$stagingDir = [IO.Directory]::CreateDirectory((Join-Path $outputDir $buildId)).FullName
$temporaryExe = Join-Path $stagingDir 'Rainline-Zhuoyue-Campus-Tour.exe'
$backup = Join-Path $stagingDir 'previous.exe'
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($dist, $archive)
    $source = Join-Path $PSScriptRoot 'CampusPlayer.cs'
    $arguments = @(
        '/nologo', '/optimize+', '/target:winexe', '/codepage:65001',
        '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
        '/reference:System.IO.Compression.dll', "/resource:$archive,Campus.zip",
        "/out:$temporaryExe", $source
    )
    & $compiler @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Windows launcher compilation failed.' }
    if ([IO.File]::Exists($output)) {
        try {
            [IO.File]::Replace($temporaryExe, $output, $backup)
        } catch {
            if (-not [IO.File]::Exists($output) -and [IO.File]::Exists($backup)) {
                [IO.File]::Move($backup, $output)
            }
            throw
        }
        [IO.File]::Delete($backup)
    } else {
        [IO.File]::Move($temporaryExe, $output)
    }
    Get-Item -LiteralPath $output | Select-Object FullName, Length
} finally {
    if ([IO.File]::Exists($archive)) { [IO.File]::Delete($archive) }
    if ([IO.File]::Exists($temporaryExe)) { [IO.File]::Delete($temporaryExe) }
    if (-not [IO.File]::Exists($backup)) { [IO.Directory]::Delete($stagingDir) }
}
