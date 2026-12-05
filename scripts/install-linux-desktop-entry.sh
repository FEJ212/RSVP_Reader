#!/usr/bin/env bash
set -euo pipefail

# Installs the RSVPreader application icon and .desktop entries into ~/.local/share
# so KDE Plasma / GNOME Wayland display the red-dot "R" icon everywhere:
#   - bottom taskbar / panel
#   - top-left window titlebar decoration
#   - Alt+Tab window switcher

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

ICON_SVG="${REPO_ROOT}/assets/icon.svg"
ICON_PNG_32="${REPO_ROOT}/src-tauri/icons/32x32.png"
ICON_PNG_128="${REPO_ROOT}/src-tauri/icons/128x128.png"
ICON_PNG_256="${REPO_ROOT}/src-tauri/icons/128x128@2x.png"
ICON_PNG_512="${REPO_ROOT}/src-tauri/icons/icon.png"

APPIMAGE_PATH="$(ls -1 "${REPO_ROOT}"/releases/linux/*.AppImage 2>/dev/null | head -n 1 || true)"
BINARY_PATH="${REPO_ROOT}/releases/linux/rsvpreader"

if [[ -n "${APPIMAGE_PATH}" && -x "${APPIMAGE_PATH}" ]]; then
  EXEC_TARGET="${APPIMAGE_PATH}"
elif [[ -x "${BINARY_PATH}" ]]; then
  EXEC_TARGET="${BINARY_PATH}"
elif [[ -n "${APPIMAGE_PATH}" ]]; then
  EXEC_TARGET="${APPIMAGE_PATH}"
else
  EXEC_TARGET="${BINARY_PATH}"
fi

ICONS_DIR="${HOME}/.local/share/icons/hicolor"
APPS_DIR="${HOME}/.local/share/applications"

mkdir -p \
  "${ICONS_DIR}/32x32/apps" \
  "${ICONS_DIR}/128x128/apps" \
  "${ICONS_DIR}/256x256/apps" \
  "${ICONS_DIR}/512x512/apps" \
  "${ICONS_DIR}/scalable/apps" \
  "${APPS_DIR}"

cp -f "${ICON_PNG_32}"  "${ICONS_DIR}/32x32/apps/rsvpreader.png"
cp -f "${ICON_PNG_128}" "${ICONS_DIR}/128x128/apps/rsvpreader.png"
cp -f "${ICON_PNG_256}" "${ICONS_DIR}/256x256/apps/rsvpreader.png"
cp -f "${ICON_PNG_512}" "${ICONS_DIR}/512x512/apps/rsvpreader.png"
cp -f "${ICON_SVG}"     "${ICONS_DIR}/scalable/apps/rsvpreader.svg"

# Main visible launcher (matches lowercase app_id "rsvpreader")
cat > "${APPS_DIR}/rsvpreader.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=RSVPreader
GenericName=E-book & RSVP Reader
Comment=Offline-first e-book & document reader with word-accurate RSVP mode
Exec="${EXEC_TARGET}" %f
Icon=rsvpreader
Terminal=false
Categories=Office;Viewer;Literature;
MimeType=application/epub+zip;text/plain;text/markdown;text/html;application/x-fictionbook+xml;application/vnd.openxmlformats-officedocument.wordprocessingml.document;application/vnd.oasis.opendocument.text;
StartupNotify=true
StartupWMClass=rsvpreader
EOF

# Hidden Wayland app_id aliases so KWin matches titlebar, Alt+Tab & taskbar
# regardless of whether GTK/Tauri reports "RSVPreader", "rsvpreader", or reverse-DNS id.
cat > "${APPS_DIR}/RSVPreader.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=RSVPreader
Exec="${EXEC_TARGET}" %f
Icon=rsvpreader
Terminal=false
NoDisplay=true
StartupWMClass=RSVPreader
EOF

cat > "${APPS_DIR}/com.fej212.rsvpreader.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=RSVPreader
Exec="${EXEC_TARGET}" %f
Icon=rsvpreader
Terminal=false
NoDisplay=true
StartupWMClass=com.fej212.rsvpreader
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${APPS_DIR}" >/dev/null 2>&1 || true
fi

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${ICONS_DIR}" >/dev/null 2>&1 || true
fi

# Refresh KDE Plasma 6 / 5 service cache immediately so KWin picks up the icon
# for the window titlebar, Alt+Tab switcher, and taskbar without logging out.
if command -v kbuildsycoca6 >/dev/null 2>&1; then
  kbuildsycoca6 --noincremental >/dev/null 2>&1 || true
elif command -v kbuildsycoca5 >/dev/null 2>&1; then
  kbuildsycoca5 --noincremental >/dev/null 2>&1 || true
fi

echo "Installed RSVPreader desktop entries and icons:"
echo "  Exec:    ${EXEC_TARGET}"
echo "  Icons:   ${ICONS_DIR}/*/apps/rsvpreader.*"
echo "  Desktop: ${APPS_DIR}/{rsvpreader,RSVPreader,com.fej212.rsvpreader}.desktop"
echo "Restart RSVPreader to see the icon in the titlebar, Alt+Tab, and taskbar."
