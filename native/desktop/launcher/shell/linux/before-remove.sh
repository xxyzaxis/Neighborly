#!/bin/sh
set -e
if [ -e /etc/apparmor.d/neighborly ] && command -v apparmor_parser >/dev/null 2>&1; then
	apparmor_parser -R /etc/apparmor.d/neighborly >/dev/null 2>&1 || true
fi
