#!/usr/bin/env bash
set -euo pipefail

# Builds static Linux package repositories (DNF/RPM, APT/DEB, Pacman/Arch)
# suitable for hosting on GitHub Pages (https://fej212.github.io/RSVP_Reader/).
#
# Expected inputs (env or defaults):
#   ARTIFACTS_DIR               Directory containing built .rpm and .deb files
#   OUT_DIR                     Output directory for GitHub Pages (default: pages)
#   VERSION                     App version (e.g. 0.1.1)
#   REPO_BASE_URL               Public base URL (default: https://fej212.github.io/RSVP_Reader)
#   LICENSE_FILE                Path to LICENSE file (default: LICENSE)
#   LINUX_REPO_GPG_PRIVATE_KEY  Optional ASCII-armored GPG private key
#   LINUX_REPO_GPG_PASSPHRASE   Optional passphrase for the GPG private key

ARTIFACTS_DIR="${ARTIFACTS_DIR:-linux-artifacts}"
OUT_DIR="${OUT_DIR:-pages}"
VERSION="${VERSION:?VERSION must be set}"
REPO_BASE_URL="${REPO_BASE_URL:-https://fej212.github.io/RSVP_Reader}"
LICENSE_FILE="${LICENSE_FILE:-LICENSE}"

RPM_FILE="$(find "${ARTIFACTS_DIR}" -maxdepth 2 -type f -name '*.rpm' | head -n 1)"
DEB_FILE="$(find "${ARTIFACTS_DIR}" -maxdepth 2 -type f -name '*.deb' | head -n 1)"

if [[ -z "${RPM_FILE}" || -z "${DEB_FILE}" ]]; then
  echo "Error: expected both .rpm and .deb in ${ARTIFACTS_DIR}" >&2
  ls -la "${ARTIFACTS_DIR}" >&2 || true
  exit 1
fi

rm -rf "${OUT_DIR}"
mkdir -p "${OUT_DIR}/rpm" "${OUT_DIR}/apt/pool/main" "${OUT_DIR}/arch/x86_64"

# --- Optional GPG setup -------------------------------------------------------
GPG_ENABLED=0
GPG_KEY_ID=""
GPG_PASS_FILE=""
GPG_COMMON_ARGS=(--batch --yes --pinentry-mode loopback)

cleanup() {
  if [[ -n "${GPG_PASS_FILE}" && -f "${GPG_PASS_FILE}" ]]; then
    rm -f "${GPG_PASS_FILE}"
  fi
}
trap cleanup EXIT

if [[ -n "${LINUX_REPO_GPG_PRIVATE_KEY:-}" ]]; then
  echo "Configuring GPG signing for Linux repositories..."
  mkdir -p "${HOME}/.gnupg"
  chmod 700 "${HOME}/.gnupg"
  printf 'allow-loopback-pinentry\n' >> "${HOME}/.gnupg/gpg-agent.conf"
  gpgconf --kill gpg-agent || true

  if [[ -n "${LINUX_REPO_GPG_PASSPHRASE:-}" ]]; then
    GPG_PASS_FILE="$(mktemp)"
    chmod 600 "${GPG_PASS_FILE}"
    printf '%s' "${LINUX_REPO_GPG_PASSPHRASE}" > "${GPG_PASS_FILE}"
    GPG_COMMON_ARGS+=(--passphrase-file "${GPG_PASS_FILE}")
  fi

  printf '%s\n' "${LINUX_REPO_GPG_PRIVATE_KEY}" | gpg "${GPG_COMMON_ARGS[@]}" --import
  GPG_KEY_ID="$(gpg --list-secret-keys --with-colons | awk -F: '/^fpr:/ {print $10; exit}')"
  if [[ -z "${GPG_KEY_ID}" ]]; then
    echo "Error: failed to read imported GPG key fingerprint" >&2
    exit 1
  fi

  gpg --armor --export "${GPG_KEY_ID}" > "${OUT_DIR}/gpg.key"
  GPG_ENABLED=1
  echo "GPG signing enabled (fingerprint: ${GPG_KEY_ID})."
else
  echo "::warning::LINUX_REPO_GPG_PRIVATE_KEY secret not set — publishing unsigned Linux repositories."
fi

# --- 1. Fedora / RHEL / openSUSE DNF (RPM) repository -------------------------
echo "Building DNF/RPM repository..."
RPM_BASENAME="$(basename "${RPM_FILE}")"
cp "${RPM_FILE}" "${OUT_DIR}/rpm/${RPM_BASENAME}"

if [[ "${GPG_ENABLED}" -eq 1 ]]; then
  if [[ -n "${GPG_PASS_FILE}" ]]; then
    PASS_OPT="--passphrase-file ${GPG_PASS_FILE}"
  else
    PASS_OPT=""
  fi
  cat > "${HOME}/.rpmmacros" <<EOF
%_signature gpg
%__gpg /usr/bin/gpg
%_gpg_name ${GPG_KEY_ID}
%_gpg_digest_algo sha256
%_gpg_sign_cmd_extra_args --batch --pinentry-mode loopback ${PASS_OPT}
EOF
  rpmsign --addsign "${OUT_DIR}/rpm/${RPM_BASENAME}"
fi

createrepo_c --database "${OUT_DIR}/rpm"

if [[ "${GPG_ENABLED}" -eq 1 ]]; then
  gpg "${GPG_COMMON_ARGS[@]}" -u "${GPG_KEY_ID}" --digest-algo SHA256 --detach-sign --armor "${OUT_DIR}/rpm/repodata/repomd.xml"
  cat > "${OUT_DIR}/rpm/rsvpreader.repo" <<EOF
[rsvpreader]
name=RSVPreader Repository
baseurl=${REPO_BASE_URL}/rpm
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=${REPO_BASE_URL}/gpg.key
EOF
else
  cat > "${OUT_DIR}/rpm/rsvpreader.repo" <<EOF
[rsvpreader]
name=RSVPreader Repository
baseurl=${REPO_BASE_URL}/rpm
enabled=1
gpgcheck=0
EOF
fi

# --- 2. Ubuntu / Debian / Mint APT (DEB) repository ---------------------------
echo "Building APT/DEB repository..."
DEB_BASENAME="$(basename "${DEB_FILE}")"
cp "${DEB_FILE}" "${OUT_DIR}/apt/pool/main/${DEB_BASENAME}"

(
  cd "${OUT_DIR}/apt"
  dpkg-scanpackages --multiversion pool/main > Packages
  gzip -k -f Packages
  apt-ftparchive \
    -o APT::FTPArchive::Release::Origin="RSVPreader" \
    -o APT::FTPArchive::Release::Label="RSVPreader" \
    -o APT::FTPArchive::Release::Suite="stable" \
    -o APT::FTPArchive::Release::Architectures="amd64" \
    -o APT::FTPArchive::Release::Description="Official RSVPreader APT repository" \
    release . > Release

  if [[ "${GPG_ENABLED}" -eq 1 ]]; then
    gpg "${GPG_COMMON_ARGS[@]}" -u "${GPG_KEY_ID}" --digest-algo SHA256 -abs -o Release.gpg Release
    gpg "${GPG_COMMON_ARGS[@]}" -u "${GPG_KEY_ID}" --digest-algo SHA256 --clearsign -o InRelease Release
  fi
)

if [[ "${GPG_ENABLED}" -eq 1 ]]; then
  printf 'deb [arch=amd64 signed-by=/usr/share/keyrings/rsvpreader.gpg] %s/apt ./\n' "${REPO_BASE_URL}" \
    > "${OUT_DIR}/apt/rsvpreader.list"
else
  printf 'deb [arch=amd64 trusted=yes] %s/apt ./\n' "${REPO_BASE_URL}" \
    > "${OUT_DIR}/apt/rsvpreader.list"
fi

# --- 3. Arch Linux / Manjaro / EndeavourOS Pacman repository ------------------
echo "Building Arch Linux Pacman repository..."
ARCH_WORK="$(mktemp -d)"
mkdir -p "${ARCH_WORK}/pkgroot" "${ARCH_WORK}/repo"
dpkg-deb -x "${DEB_FILE}" "${ARCH_WORK}/pkgroot"

if [[ -f "${LICENSE_FILE}" ]]; then
  mkdir -p "${ARCH_WORK}/pkgroot/usr/share/licenses/rsvpreader"
  cp "${LICENSE_FILE}" "${ARCH_WORK}/pkgroot/usr/share/licenses/rsvpreader/LICENSE"
fi

PKG_SIZE="$(du -sb "${ARCH_WORK}/pkgroot" | awk '{print $1}')"
BUILD_DATE="$(date +%s)"
ARCH_PKG_NAME="rsvpreader-${VERSION}-1-x86_64.pkg.tar.zst"

cat > "${ARCH_WORK}/pkgroot/.PKGINFO" <<EOF
pkgname = rsvpreader
pkgbase = rsvpreader
pkgver = ${VERSION}-1
pkgdesc = Offline-first EPUB reader with word-accurate RSVP mode
url = https://github.com/FEJ212/RSVP_Reader
builddate = ${BUILD_DATE}
packager = FEJ212 <https://github.com/FEJ212/RSVP_Reader>
size = ${PKG_SIZE}
arch = x86_64
license = GPL-3.0-only
depend = gtk3
depend = webkit2gtk-4.1
depend = hicolor-icon-theme
EOF

docker run --rm -v "${ARCH_WORK}:/work" archlinux:latest bash -c "
  set -euo pipefail
  cd /work/pkgroot
  LANG=C bsdtar -cf - .PKGINFO usr | zstd -c -T0 -19 > /work/repo/${ARCH_PKG_NAME}
"

if [[ "${GPG_ENABLED}" -eq 1 ]]; then
  gpg "${GPG_COMMON_ARGS[@]}" -u "${GPG_KEY_ID}" --detach-sign --output "${ARCH_WORK}/repo/${ARCH_PKG_NAME}.sig" "${ARCH_WORK}/repo/${ARCH_PKG_NAME}"
fi

docker run --rm -v "${ARCH_WORK}:/work" archlinux:latest bash -c "
  set -euo pipefail
  repo-add /work/repo/rsvpreader.db.tar.gz /work/repo/${ARCH_PKG_NAME}
"

cp "${ARCH_WORK}/repo/${ARCH_PKG_NAME}" "${OUT_DIR}/arch/x86_64/"
if [[ -f "${ARCH_WORK}/repo/${ARCH_PKG_NAME}.sig" ]]; then
  cp "${ARCH_WORK}/repo/${ARCH_PKG_NAME}.sig" "${OUT_DIR}/arch/x86_64/"
fi
cp -L "${ARCH_WORK}/repo/rsvpreader.db.tar.gz" "${OUT_DIR}/arch/x86_64/rsvpreader.db.tar.gz"
cp -L "${ARCH_WORK}/repo/rsvpreader.db.tar.gz" "${OUT_DIR}/arch/x86_64/rsvpreader.db"
cp -L "${ARCH_WORK}/repo/rsvpreader.files.tar.gz" "${OUT_DIR}/arch/x86_64/rsvpreader.files.tar.gz"
cp -L "${ARCH_WORK}/repo/rsvpreader.files.tar.gz" "${OUT_DIR}/arch/x86_64/rsvpreader.files"

if [[ "${GPG_ENABLED}" -eq 1 ]]; then
  gpg "${GPG_COMMON_ARGS[@]}" -u "${GPG_KEY_ID}" --detach-sign --output "${OUT_DIR}/arch/x86_64/rsvpreader.db.tar.gz.sig" "${OUT_DIR}/arch/x86_64/rsvpreader.db.tar.gz"
  cp "${OUT_DIR}/arch/x86_64/rsvpreader.db.tar.gz.sig" "${OUT_DIR}/arch/x86_64/rsvpreader.db.sig"
fi

rm -rf "${ARCH_WORK}"

# --- 4. Download Hub & Linux Repos landing page (GitHub Pages index.html) -----
cat > "${OUT_DIR}/index.html" <<'EOF'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>RSVPreader — Download for Windows, Linux &amp; Android</title>
  <style>
    :root {
      --bg: #ffffff;
      --surface: #f7f7f8;
      --border: #e2e2e6;
      --border-strong: #c9c9d1;
      --text: #17171a;
      --muted: #5a5a66;
      --accent: #c83e2b;
      --accent-hover: #ad3221;
      --code-bg: #f0f0f3;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #141416;
        --surface: #1d1d21;
        --border: #2c2c33;
        --border-strong: #3e3e48;
        --text: #f3f3f5;
        --muted: #a1a1ad;
        --accent: #e0523e;
        --accent-hover: #c83e2b;
        --code-bg: #111114;
      }
    }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      max-width: 820px;
      margin: 0 auto;
      padding: 2.5rem 1.25rem 3.5rem;
      line-height: 1.6;
    }
    header { margin-bottom: 1.75rem; }
    .brand { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.35rem; }
    .brand-mark {
      width: 36px; height: 36px; border-radius: 6px;
      background: var(--text); color: var(--bg);
      display: inline-flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 1.15rem; position: relative;
    }
    .brand-mark::after {
      content: ""; width: 7px; height: 7px; border-radius: 999px;
      background: var(--accent); position: absolute; right: 5px; bottom: 5px;
    }
    h1 { margin: 0; font-size: 1.75rem; letter-spacing: -0.02em; }
    .subtitle { color: var(--muted); margin: 0.25rem 0 0.75rem; }
    .meta { font-size: 0.88rem; color: var(--muted); display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; }
    .meta a { color: var(--accent); text-decoration: none; font-weight: 600; }
    .meta a:hover { text-decoration: underline; }

    .platform-tabs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.5rem;
      padding: 0.35rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 1.5rem;
    }
    .platform-tab {
      appearance: none;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-weight: 600;
      font-size: 0.96rem;
      padding: 0.65rem 0.75rem;
      border-radius: 6px;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .platform-tab:hover { color: var(--text); }
    .platform-tab[aria-selected="true"] {
      background: var(--bg);
      color: var(--text);
      border-color: var(--border-strong);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }

    .panel { display: none; }
    .panel.active { display: block; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1.25rem 1.35rem;
      margin-bottom: 1rem;
    }
    .card h2 { margin: 0 0 0.35rem; font-size: 1.15rem; }
    .card h3 { margin: 1.1rem 0 0.4rem; font-size: 0.96rem; }
    .card p { margin: 0.35rem 0 0.75rem; color: var(--muted); font-size: 0.93rem; }
    .btn-row { display: flex; flex-wrap: wrap; gap: 0.65rem; margin: 0.9rem 0 0.5rem; }
    .btn {
      display: inline-flex; align-items: center; gap: 0.4rem;
      padding: 0.62rem 1.05rem; border-radius: 6px;
      font-weight: 600; font-size: 0.92rem; text-decoration: none;
      border: 1px solid var(--border-strong);
      color: var(--text); background: var(--bg);
    }
    .btn:hover { border-color: var(--text); }
    .btn-primary {
      background: var(--accent); border-color: var(--accent); color: #fff;
    }
    .btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }

    .code-wrap { position: relative; margin: 0.4rem 0 0.9rem; }
    pre {
      background: var(--code-bg);
      border: 1px solid var(--border);
      padding: 0.85rem 4.75rem 0.85rem 0.95rem;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 0.84rem;
      margin: 0;
    }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .copy-btn {
      position: absolute; top: 0.5rem; right: 0.5rem;
      font: inherit; font-size: 0.76rem; font-weight: 600;
      padding: 0.28rem 0.55rem; border-radius: 4px;
      border: 1px solid var(--border-strong);
      background: var(--surface); color: var(--text); cursor: pointer;
    }
    .copy-btn:hover { border-color: var(--accent); color: var(--accent); }
    .hint { font-size: 0.84rem; color: var(--muted); margin-top: 0.5rem; }
    footer {
      margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--border);
      font-size: 0.84rem; color: var(--muted);
      display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.5rem;
    }
    footer a { color: var(--accent); text-decoration: none; }
    @media (max-width: 540px) {
      .platform-tab { font-size: 0.88rem; padding: 0.55rem 0.4rem; }
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">R</span>
      <h1>RSVPreader</h1>
    </div>
    <p class="subtitle">Offline e-book &amp; document reader with word-accurate RSVP speed-reading · EPUB, FB2, MD, TXT, DOCX, ODT, HTML</p>
    <div class="meta">
      <span>Latest release: <strong>v__VERSION__</strong></span>
      <span>·</span>
      <span>License: GNU GPLv3</span>
      <span>·</span>
      <a href="https://github.com/FEJ212/RSVP_Reader/releases/tag/v__VERSION__">Release notes &amp; all assets</a>
      <span>·</span>
      <a href="https://github.com/FEJ212/RSVP_Reader">Source code</a>
    </div>
  </header>

  <div class="platform-tabs" role="tablist" aria-label="Choose your platform">
    <button type="button" class="platform-tab" role="tab" id="tab-windows" aria-controls="panel-windows" aria-selected="false" data-platform="windows">Windows</button>
    <button type="button" class="platform-tab" role="tab" id="tab-linux" aria-controls="panel-linux" aria-selected="true" data-platform="linux">Linux</button>
    <button type="button" class="platform-tab" role="tab" id="tab-android" aria-controls="panel-android" aria-selected="false" data-platform="android">Android</button>
  </div>

  <section id="panel-windows" class="panel" role="tabpanel" aria-labelledby="tab-windows">
    <div class="card">
      <h2>Download for Windows (x64)</h2>
      <p>Native Tauri desktop application for Windows 10 and Windows 11. Completely offline — no telemetry, no account required.</p>
      <div class="btn-row">
        <a class="btn btn-primary" href="https://github.com/FEJ212/RSVP_Reader/releases/download/v__VERSION__/RSVPreader___VERSION___x64_en-US.msi">Download .msi installer (Recommended)</a>
        <a class="btn" href="https://github.com/FEJ212/RSVP_Reader/releases/download/v__VERSION__/RSVPreader___VERSION___x64-setup.exe">Download .exe installer</a>
      </div>
      <p class="hint">Tip: The <strong>.msi</strong> installer is recommended on Windows (fewer SmartScreen / antivirus false positives than unsigned NSIS <code>.exe</code>). If Windows SmartScreen warns about an unsigned app, click <em>More info → Run anyway</em>.</p>
    </div>
  </section>

  <section id="panel-linux" class="panel active" role="tabpanel" aria-labelledby="tab-linux">
    <div class="card">
      <h2>Install via package manager (automatic updates)</h2>
      <p>Add the signed RSVPreader repository once — future releases arrive automatically with your regular system upgrades.</p>

      <h3>Fedora / RHEL / Rocky / Alma / Nobara (<code>dnf</code>)</h3>
      <div class="code-wrap">
        <button type="button" class="copy-btn" data-copy>Copy</button>
        <pre><code>sudo curl -fsSL __REPO_BASE_URL__/rpm/rsvpreader.repo -o /etc/yum.repos.d/rsvpreader.repo
sudo dnf install -y rsvpreader</code></pre>
      </div>

      <h3>Ubuntu / Debian / Linux Mint / Pop!_OS (<code>apt</code>)</h3>
      <div class="code-wrap">
        <button type="button" class="copy-btn" data-copy>Copy</button>
        <pre><code>(KEY=$(curl -fsSL __REPO_BASE_URL__/gpg.key 2&gt;/dev/null) &amp;&amp; printf '%s\n' "$KEY" | sudo gpg --yes --dearmor -o /usr/share/keyrings/rsvpreader.gpg || true) &amp;&amp; sudo curl -fsSL __REPO_BASE_URL__/apt/rsvpreader.list -o /etc/apt/sources.list.d/rsvpreader.list
sudo apt update &amp;&amp; sudo apt install -y rsvpreader</code></pre>
      </div>

      <h3>Arch Linux / Manjaro / EndeavourOS / CachyOS (<code>pacman</code>)</h3>
      <div class="code-wrap">
        <button type="button" class="copy-btn" data-copy>Copy</button>
        <pre><code>printf '\n[rsvpreader]\nSigLevel = Optional TrustAll\nServer = __REPO_BASE_URL__/arch/$arch\n' | sudo tee -a /etc/pacman.conf &gt;/dev/null
sudo pacman -Sy rsvpreader</code></pre>
      </div>

      <h3>openSUSE (<code>zypper</code>)</h3>
      <div class="code-wrap">
        <button type="button" class="copy-btn" data-copy>Copy</button>
        <pre><code>sudo zypper ar -f __REPO_BASE_URL__/rpm rsvpreader
sudo zypper in -y rsvpreader</code></pre>
      </div>
    </div>

    <div class="card">
      <h2>Universal Linux AppImage</h2>
      <p>Prefer a portable single file without adding a repository? Download the AppImage directly:</p>
      <div class="btn-row">
        <a class="btn" href="https://github.com/FEJ212/RSVP_Reader/releases/download/v__VERSION__/rsvpreader___VERSION___amd64.AppImage">Download .AppImage (x86_64)</a>
        <a class="btn" href="https://github.com/FEJ212/RSVP_Reader/releases/tag/v__VERSION__">All Linux packages (.rpm / .deb)</a>
      </div>
    </div>
  </section>

  <section id="panel-android" class="panel" role="tabpanel" aria-labelledby="tab-android">
    <div class="card">
      <h2>Download for Android (arm64)</h2>
      <p>Signed release APK with Android Storage Access Framework (SAF) folder sync and seamless in-place updates between versions.</p>
      <div class="btn-row">
        <a class="btn btn-primary" href="https://github.com/FEJ212/RSVP_Reader/releases/download/v__VERSION__/RSVPreader___VERSION___arm64.apk">Download Android .apk (v__VERSION__)</a>
      </div>
      <p class="hint">On first installation outside Google Play, allow installing unknown apps from your browser/file manager. Subsequent versions update directly in place without losing your library or settings.</p>
    </div>
  </section>

  <footer>
    <span>RSVPreader v__VERSION__ · GNU GPL-3.0-only</span>
    <span><a href="https://github.com/FEJ212/RSVP_Reader/releases/latest">GitHub Releases</a> · <a href="__REPO_BASE_URL__/gpg.key">GPG Public Key</a></span>
  </footer>

  <script>
    (function () {
      var tabs = Array.prototype.slice.call(document.querySelectorAll('.platform-tab'));
      var panels = {
        windows: document.getElementById('panel-windows'),
        linux: document.getElementById('panel-linux'),
        android: document.getElementById('panel-android')
      };

      function selectPlatform(platform, updateHash) {
        if (!panels[platform]) platform = 'linux';
        tabs.forEach(function (tab) {
          var active = tab.getAttribute('data-platform') === platform;
          tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        Object.keys(panels).forEach(function (key) {
          panels[key].classList.toggle('active', key === platform);
        });
        if (updateHash && history.replaceState) {
          history.replaceState(null, '', '#' + platform);
        }
      }

      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          selectPlatform(tab.getAttribute('data-platform'), true);
        });
      });

      function detectInitialPlatform() {
        var hash = (window.location.hash || '').replace('#', '').toLowerCase();
        if (panels[hash]) return hash;
        var ua = (navigator.userAgent || '').toLowerCase();
        if (ua.indexOf('android') !== -1) return 'android';
        if (ua.indexOf('win') !== -1) return 'windows';
        return 'linux';
      }

      selectPlatform(detectInitialPlatform(), false);

      document.querySelectorAll('[data-copy]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var code = btn.parentElement && btn.parentElement.querySelector('code');
          if (!code || !navigator.clipboard) return;
          navigator.clipboard.writeText(code.textContent.trim()).then(function () {
            var prev = btn.textContent;
            btn.textContent = 'Copied!';
            setTimeout(function () { btn.textContent = prev; }, 1500);
          });
        });
      });
    })();
  </script>
</body>
</html>
EOF
sed -i \
  -e "s|__VERSION__|${VERSION}|g" \
  -e "s|__REPO_BASE_URL__|${REPO_BASE_URL}|g" \
  "${OUT_DIR}/index.html"

echo "Linux repositories built successfully in ${OUT_DIR}/"
find "${OUT_DIR}" -maxdepth 3 -type f | sort
