# Builds android\build\SwasthyoID.apk: the live site in an app, with the phone's own alarm. No Gradle and no library: only Java 17 and
# three parts of the Android SDK (platform 36, build-tools 36.1), unpacked under -Tools.
#
# The signing key is made once under -Tools, never in this repository. KEEP A COPY of that folder's "key": a phone takes a new version
# over the old one only when both are signed with the same key.
param([string]$Tools = "P:\android-tools")
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$public = Join-Path (Split-Path -Parent $here) "web\public"
$out = Join-Path $here "build"
$jdk = (Get-ChildItem "$Tools\jdk" -Directory)[0].FullName + "\bin"
$bt = (Get-ChildItem "$Tools\build-tools" -Directory)[0].FullName
$sdk = (Get-ChildItem "$Tools\platform" -Directory)[0].FullName + "\android.jar"
function Run([string]$program) {
    & $program @args
    if ($LASTEXITCODE) { throw "$(Split-Path -Leaf $program) failed ($LASTEXITCODE)" }
}

if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory "$out\res\drawable-nodpi", "$out\classes", "$out\gen", "$out\dex" | Out-Null
Copy-Item "$public\icon-maskable-512.png" "$out\res\drawable-nodpi\boat.png" # the site's own pictures, so there is one of each
Copy-Item "$public\badge-96.png" "$out\res\drawable-nodpi\badge.png"

$code = [int](git -C $here rev-list --count HEAD) # grows with every commit, as a newer version must
Run "$bt\aapt2.exe" compile --dir "$here\res" -o "$out\own.zip"
Run "$bt\aapt2.exe" compile --dir "$out\res" -o "$out\site.zip"
Run "$bt\aapt2.exe" link -o "$out\bare.apk" -I $sdk --manifest "$here\AndroidManifest.xml" --java "$out\gen" --min-sdk-version 26 --target-sdk-version 34 `
    --version-code $code --version-name "1.$code" "$out\own.zip" "$out\site.zip"

$java = Get-ChildItem -Recurse "$here\java", "$out\gen" -Filter *.java | ForEach-Object FullName
Run "$jdk\javac.exe" -encoding UTF-8 --release 11 "-Xlint:all,-options,-deprecation" -classpath $sdk -d "$out\classes" @java
Run "$jdk\java.exe" -cp "$out\classes" app.vercel.swasthyoid.Times # its own check
$classes = Get-ChildItem -Recurse "$out\classes" -Filter *.class | ForEach-Object FullName
Run "$jdk\java.exe" -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $sdk --output "$out\dex" @classes
Run "$jdk\jar.exe" --update --file "$out\bare.apk" --no-manifest -C "$out\dex" classes.dex
Run "$bt\zipalign.exe" -f 4 "$out\bare.apk" "$out\aligned.apk"

$key = "$Tools\key\swasthyoid.jks"
$pass = "$Tools\key\password.txt"
if (-not (Test-Path $key)) {
    New-Item -ItemType Directory -Force "$Tools\key" | Out-Null
    $random = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
    [IO.File]::WriteAllText($pass, [Convert]::ToBase64String($random))
    Run "$jdk\keytool.exe" -genkeypair -keystore $key -storetype PKCS12 "-storepass:file" $pass -alias app -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=SwasthyoID"
    Write-Output "a new signing key is in $Tools\key: keep a copy of that folder"
}
Run "$jdk\java.exe" -jar "$bt\lib\apksigner.jar" sign --ks $key --ks-pass "file:$pass" --out "$out\SwasthyoID.apk" "$out\aligned.apk"
Run "$jdk\java.exe" -jar "$bt\lib\apksigner.jar" verify --verbose "$out\SwasthyoID.apk"
Write-Output "version 1.$code -> $out\SwasthyoID.apk"
