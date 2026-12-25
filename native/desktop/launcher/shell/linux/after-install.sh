#!/bin/sh
set -e
if [ -e /etc/apparmor.d/abi/4.0 ] && command -v apparmor_parser >/dev/null 2>&1; then
	apparmor_parser -r /etc/apparmor.d/neighborly >/dev/null 2>&1 || true
else
	rm -f /etc/apparmor.d/neighborly
fi
if command -v update-desktop-database >/dev/null 2>&1; then
	update-desktop-database -q /usr/share/applications || true
fi
