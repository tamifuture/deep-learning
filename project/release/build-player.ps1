param([string]$Dist = (Join-Path $PSScriptRoot '../web/dist'),
      [string]$Output = (Join-Path $PSScriptRoot '雨线·卓越楼.exe'))
$ErrorActionPreference = 'Stop'
$distPath = (Resolve-Path -LiteralPath $Dist).Path
if (!(Test-Path -LiteralPath (Join-Path $distPath 'index.html'))) { throw '请先运行 pnpm --dir web build' }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$archive = Join-Path ([IO.Path]::GetTempPath()) ('imu-campus-' + [guid]::NewGuid() + '.zip')
try {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::CreateFromDirectory($distPath,$archive)
  $source = Join-Path $PSScriptRoot 'CampusPlayer.cs'
  & $compiler /nologo /optimize+ /target:winexe /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.IO.Compression.dll "/resource:$archive,Campus.zip" "/out:$Output" $source
  if ($LASTEXITCODE -ne 0) { throw '体验程序编译失败' }
  Get-Item -LiteralPath $Output | Select-Object FullName,Length
} finally {
  if ([IO.File]::Exists($archive)) { [IO.File]::Delete($archive) }
}
