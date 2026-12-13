<#
.SYNOPSIS
    Builds the Xadrez 3D Android app without Gradle:
    aapt2 compile/link -> javac -> d8 -> jar (add classes.dex) -> zipalign -> apksigner.

.DESCRIPTION
    Output: build\xadrez.apk, signed with keystore\debug.keystore (created on first run).
    -Test only compiles and runs the plain-Java tests (test\Type4TagTest.java, test\UrlRulesTest.java)
    with the JDK (no Android SDK needed).
    Windows PowerShell 5.1 compatible. Keep this file ASCII-only (5.1 reads BOM-less files as ANSI).

.EXAMPLE
    .\build.ps1 -Test -Jdk "C:\Program Files\Eclipse Adoptium\jdk-17.0.13.11-hotspot"

.EXAMPLE
    .\build.ps1 -Jdk "C:\Program Files\Eclipse Adoptium\jdk-17.0.13.11-hotspot" -Sdk "$env:LOCALAPPDATA\Android\Sdk"
#>
[CmdletBinding()]
param(
    [string]$Jdk = $env:JAVA_HOME,
    [string]$Sdk = $env:ANDROID_SDK_ROOT,
    [string]$BuildToolsVersion = '35.0.0',
    [string]$Platform = 'android-35',
    [switch]$Test
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot
$Build = Join-Path $Root 'build'
$PackageName = 'com.tiagosalviatto.xadrez'
$MinSdk = '26'
$TargetSdk = '35'

# ---------------------------------------------------------------- helpers ---

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Exe,
        [Parameter(Position = 1)][string[]]$ArgList = @()
    )
    if (-not (Test-Path -LiteralPath $Exe -PathType Leaf)) {
        throw "Tool not found: $Exe"
    }
    Write-Host ('> ' + (Split-Path -Leaf $Exe) + ' ' + ($ArgList -join ' ')) -ForegroundColor DarkGray
    # Tools print warnings on stderr; only the exit code decides success.
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $Exe @ArgList
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    if ($code -ne 0) {
        throw "FAILED (exit code $code): $(Split-Path -Leaf $Exe)"
    }
}

function Write-Step([string]$Text) {
    Write-Host ''
    Write-Host "== $Text" -ForegroundColor Cyan
}

function Reset-Directory([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        Remove-Item -LiteralPath $Path -Recurse -Force
    }
    New-Item -ItemType Directory -Path $Path -Force | Out-Null
}

function Assert-File([string]$Path, [string]$Hint) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Missing file: $Path`n    $Hint"
    }
}

function Get-FilePaths([string]$Dir, [string]$Filter) {
    @(Get-ChildItem -LiteralPath $Dir -Recurse -File -Filter $Filter | ForEach-Object { $_.FullName })
}

# -------------------------------------------------------------------- JDK ---

if (-not $Jdk) {
    throw 'No JDK: pass -Jdk <JDK 17 folder> or set JAVA_HOME.'
}
$javac = Join-Path $Jdk 'bin\javac.exe'
$java = Join-Path $Jdk 'bin\java.exe'
$jar = Join-Path $Jdk 'bin\jar.exe'
$keytool = Join-Path $Jdk 'bin\keytool.exe'
$jdkHint = 'Pass -Jdk with a JDK 17 folder (it must contain bin\javac.exe; a JRE is not enough).'
foreach ($tool in @($javac, $java, $jar, $keytool)) {
    Assert-File $tool $jdkHint
}
Invoke-Native $java @('-version')

# ------------------------------------------------------------- unit tests ---

if ($Test) {
    Write-Step 'Unit tests: Type4Tag + UrlRules (plain Java, no Android)'
    $testOut = Join-Path $Build 'test-classes'
    Reset-Directory $testOut
    # Compiled without android.jar on purpose: an android.* import here fails the build.
    Invoke-Native $javac @('-encoding', 'UTF-8', '-d', $testOut,
        (Join-Path $Root 'src\com\tiagosalviatto\xadrez\Type4Tag.java'),
        (Join-Path $Root 'src\com\tiagosalviatto\xadrez\UrlRules.java'),
        (Join-Path $Root 'test\Type4TagTest.java'),
        (Join-Path $Root 'test\UrlRulesTest.java'))
    foreach ($testClass in @('Type4TagTest', 'UrlRulesTest')) {
        Write-Host "-- $testClass"
        Invoke-Native $java @('-cp', $testOut, "$PackageName.$testClass")
    }
    Write-Host 'Unit tests OK.' -ForegroundColor Green
    return
}

# -------------------------------------------------------------------- SDK ---

if (-not $Sdk) { $Sdk = $env:ANDROID_HOME }
if (-not $Sdk) { $Sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }

$buildTools = Join-Path $Sdk "build-tools\$BuildToolsVersion"
$androidJar = Join-Path $Sdk "platforms\$Platform\android.jar"
$aapt2 = Join-Path $buildTools 'aapt2.exe'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$d8Jar = Join-Path $buildTools 'lib\d8.jar'
$apksignerJar = Join-Path $buildTools 'lib\apksigner.jar'

$sdkHint = "SDK used: $Sdk  -> install with: sdkmanager ""platforms;$Platform"" ""build-tools;$BuildToolsVersion"" (or pass -Sdk)"
foreach ($file in @($androidJar, $aapt2, $zipalign, $d8Jar, $apksignerJar)) {
    Assert-File $file $sdkHint
}

# ------------------------------------------------------------------ paths ---

$manifest = Join-Path $Root 'AndroidManifest.xml'
$resDir = Join-Path $Root 'res'
$srcDir = Join-Path $Root 'src'
$genDir = Join-Path $Build 'gen'
$classesDir = Join-Path $Build 'classes'
$dexDir = Join-Path $Build 'dex'
$resZip = Join-Path $Build 'res.zip'
$apkResources = Join-Path $Build 'resources-only.apk'
$apkUnaligned = Join-Path $Build 'unaligned.apk'
$apkAligned = Join-Path $Build 'aligned.apk'
$apkFinal = Join-Path $Build 'xadrez.apk'
# Outside build\ so cleaning the build keeps the key: same key = "adb install -r" and
# updates over the published APK work. Not in git (see .gitignore); lives on OneDrive.
$keystoreDir = Join-Path $Root 'keystore'
$keystore = Join-Path $keystoreDir 'debug.keystore'

New-Item -ItemType Directory -Path $Build -Force | Out-Null
foreach ($dir in @($genDir, $classesDir, $dexDir)) {
    Reset-Directory $dir
}
foreach ($file in @($resZip, $apkResources, $apkUnaligned, $apkAligned, $apkFinal)) {
    if (Test-Path -LiteralPath $file) {
        Remove-Item -LiteralPath $file -Force
    }
}

# ------------------------------------------------------------------ build ---

Write-Step '1/7 aapt2 compile (res -> res.zip)'
Invoke-Native $aapt2 @('compile', '--dir', $resDir, '-o', $resZip)

Write-Step '2/7 aapt2 link (manifest + resources -> APK without code, R.java)'
Invoke-Native $aapt2 @('link',
    '-o', $apkResources,
    '-I', $androidJar,
    '--manifest', $manifest,
    '--min-sdk-version', $MinSdk,
    '--target-sdk-version', $TargetSdk,
    '--java', $genDir,
    $resZip)

Write-Step '3/7 javac (Java 8 bytecode against android.jar)'
$sources = @(Get-FilePaths $srcDir '*.java') + @(Get-FilePaths $genDir '*.java')
Invoke-Native $javac (@('-encoding', 'UTF-8',
        '-source', '8', '-target', '8',
        '-bootclasspath', $androidJar,
        '-Xlint:-options',
        '-d', $classesDir) + $sources)

Write-Step '4/7 d8 (.class -> classes.dex)'
$classFiles = @(Get-FilePaths $classesDir '*.class')
Invoke-Native $java (@('-cp', $d8Jar, 'com.android.tools.r8.D8',
        '--min-api', $MinSdk,
        '--lib', $androidJar,
        '--output', $dexDir) + $classFiles)
Assert-File (Join-Path $dexDir 'classes.dex') 'd8 did not produce classes.dex'

Write-Step '5/7 add classes.dex to the APK (existing entries keep their compression)'
Copy-Item -LiteralPath $apkResources -Destination $apkUnaligned
Invoke-Native $jar @('--update', "--file=$apkUnaligned", '--no-manifest', '--no-compress',
    '-C', $dexDir, 'classes.dex')

Write-Step '6/7 zipalign (4-byte alignment; resources.arsc must stay stored + aligned)'
Invoke-Native $zipalign @('-p', '-f', '4', $apkUnaligned, $apkAligned)

Write-Step '7/7 sign with the debug key + verify'
if (-not (Test-Path -LiteralPath $keystore)) {
    Write-Host 'Creating keystore\debug.keystore (NEW KEY: phones with an APK signed by another key must uninstall it first)' -ForegroundColor Yellow
    New-Item -ItemType Directory -Path $keystoreDir -Force | Out-Null
    Invoke-Native $keytool @('-genkeypair',
        '-keystore', $keystore, '-storepass', 'android', '-keypass', 'android',
        '-alias', 'androiddebugkey', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
        '-dname', 'CN=Android Debug,O=Android,C=US')
}
Invoke-Native $java @('-jar', $apksignerJar, 'sign',
    '--ks', $keystore, '--ks-pass', 'pass:android',
    '--ks-key-alias', 'androiddebugkey', '--key-pass', 'pass:android',
    '--v4-signing-enabled', 'false',
    '--out', $apkFinal, $apkAligned)
Invoke-Native $java @('-jar', $apksignerJar, 'verify', '--verbose', $apkFinal)
Invoke-Native $zipalign @('-c', '-p', '4', $apkFinal)

# Android 11+ refuses targetSdk 30+ APKs whose resources.arsc is compressed.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($apkFinal)
try {
    foreach ($name in @('AndroidManifest.xml', 'classes.dex', 'resources.arsc')) {
        if ($null -eq $zip.GetEntry($name)) {
            throw "APK is missing $name"
        }
    }
    $arsc = $zip.GetEntry('resources.arsc')
    if ($arsc.CompressedLength -ne $arsc.Length) {
        throw 'resources.arsc is compressed inside the APK; Android 11+ will refuse to install it.'
    }
} finally {
    $zip.Dispose()
}

$size = (Get-Item -LiteralPath $apkFinal).Length
Write-Host ''
Write-Host "OK: $apkFinal ($size bytes)" -ForegroundColor Green
Write-Host "Install (no adb): copy to apk\xadrez.apk and open it on the phone from GitHub Pages or OneDrive"
