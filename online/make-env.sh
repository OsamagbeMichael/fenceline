#!/bin/sh
# Makes .env.online with new random passwords. Use: ./online/make-env.sh fenceline.example.com
set -eu
cd "$(dirname "$0")/.."
[ $# -eq 1 ] || { echo "Give the site's address, for example: ./online/make-env.sh fenceline.example.com"; exit 1; }
[ ! -e .env.online ] || { echo ".env.online already exists, so nothing was changed."; exit 1; }
umask 077 # only you can read the file
{
  echo "SITE=$1"
  for name in OWNER_PASSWORD WEB_PASSWORD DETECTOR_PASSWORD STREAM_SECRET DEMO_PASSWORD; do
    echo "$name=$(openssl rand -hex 32)"
  done
} > .env.online
echo "Made .env.online for $1. Its passwords are not shown here."
