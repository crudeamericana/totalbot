#!/usr/bin/env bash
# Deprecated upstream helper: the ZipBot wizard manages isolated loopback-only stores.
set -eu
printf '%s\n' 'Use python setup.py, choose local, then docker. To stop your local stores without erasing data: python setup.py --stop-local.'
exit 0
