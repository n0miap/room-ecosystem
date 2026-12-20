import hashlib
import os
import re

Import("env")

proj_dir = env.subst("$PROJECT_DIR")
esp_now_here = os.path.join(proj_dir, "include", "EspNowLink.h")
sibling_fft_dash = os.path.abspath(os.path.join(proj_dir, "..", "esp32s3-fft", "include", "EspNowLink.h"))
sibling_fft_space = os.path.abspath(os.path.join(proj_dir, "..", "esp32s3 fft", "include", "EspNowLink.h"))
sibling_fft = sibling_fft_dash if os.path.isfile(sibling_fft_dash) else sibling_fft_space
sibling_bed = os.path.abspath(os.path.join(proj_dir, "..", "bedlight", "include", "EspNowLink.h"))

def sha256_file(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()

if os.path.isfile(esp_now_here):
    here_hash = sha256_file(esp_now_here)
    for sib in (sibling_fft, sibling_bed):
        if os.path.abspath(sib) != os.path.abspath(esp_now_here) and os.path.isfile(sib):
            sib_hash = sha256_file(sib)
            if sib_hash != here_hash:
                raise RuntimeError(
                    f"[PROTOCOL MISMATCH] EspNowLink.h differs between {esp_now_here} ({here_hash[:12]}) "
                    f"and {sib} ({sib_hash[:12]}). Sync both files before building!"
                )

secrets_path = os.path.join(proj_dir, "include", "Secrets.h")
if os.path.isfile(secrets_path) and os.environ.get("SKIP_OTA_AUTH") != "1":
    with open(secrets_path, "r", encoding="utf-8") as f:
        sec_txt = f.read()
    m = re.search(r'#define\s+OTA_PASSWORD\s+"([^"]*)"', sec_txt)
    if m and m.group(1):
        proto = env.GetProjectOption("upload_protocol", "")
        if proto == "espota":
            flags = list(env.get("UPLOAD_FLAGS", []))
            if not any(str(fl).startswith("--auth") for fl in flags):
                flags.append(f"--auth={m.group(1)}")
                env.Replace(UPLOAD_FLAGS=flags)
