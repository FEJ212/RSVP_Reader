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

# --- 4. Landing page (GitHub Pages index.html) --------------------------------
cat > "${OUT_DIR}/index.html" <<'EOF'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>RSVPreader Linux Package Repositories</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 780px; margin: 2.5rem auto; padding: 0 1.25rem; line-height: 1.6; color: #1a1a1a; }
    h1 { margin-bottom: 0.25rem; }
    pre { background: #f4f4f5; padding: 0.9rem 1rem; border-radius: 6px; overflow-x: auto; font-size: 0.9rem; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .meta { color: #555; margin-bottom: 2rem; }
    a { color: #c83e2b; }
  </style>
</head>
<body>
  <h1>RSVPreader Linux Package Repositories</h1>
  <p class="meta">Latest published version: <strong>v__VERSION__</strong> · License: GPL-3.0-only · <a href="https://github.com/FEJ212/RSVP_Reader/releases/latest">GitHub Releases</a></p>

  <h2>Fedora / RHEL / Rocky / Alma / Nobara (DNF)</h2>
  <pre><code>sudo curl -fsSL __REPO_BASE_URL__/rpm/rsvpreader.repo -o /etc/yum.repos.d/rsvpreader.repo
sudo dnf install -y rsvpreader</code></pre>

  <h2>Ubuntu / Debian / Linux Mint / Pop!_OS (APT)</h2>
  <pre><code>(KEY=$(curl -fsSL __REPO_BASE_URL__/gpg.key 2&gt;/dev/null) &amp;&amp; printf '%s\n' "$KEY" | sudo gpg --yes --dearmor -o /usr/share/keyrings/rsvpreader.gpg || true) &amp;&amp; sudo curl -fsSL __REPO_BASE_URL__/apt/rsvpreader.list -o /etc/apt/sources.list.d/rsvpreader.list
sudo apt update &amp;&amp; sudo apt install -y rsvpreader</code></pre>

  <h2>Arch Linux / Manjaro / EndeavourOS / CachyOS (Pacman)</h2>
  <pre><code>printf '\n[rsvpreader]\nSigLevel = Optional TrustAll\nServer = __REPO_BASE_URL__/arch/$arch\n' | sudo tee -a /etc/pacman.conf &gt;/dev/null
sudo pacman -Sy rsvpreader</code></pre>

  <h2>openSUSE (Zypper)</h2>
  <pre><code>sudo zypper ar -f __REPO_BASE_URL__/rpm rsvpreader
sudo zypper in -y rsvpreader</code></pre>
</body>
</html>
EOF
sed -i \
  -e "s|__VERSION__|${VERSION}|g" \
  -e "s|__REPO_BASE_URL__|${REPO_BASE_URL}|g" \
  "${OUT_DIR}/index.html"

echo "Linux repositories built successfully in ${OUT_DIR}/"
find "${OUT_DIR}" -maxdepth 3 -type f | sort
