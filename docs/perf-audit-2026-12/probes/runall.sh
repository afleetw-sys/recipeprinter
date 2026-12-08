#!/bin/bash
# Runs probes one at a time, each only once the machine is quiet.
cd "$(dirname "$0")"
idle() { top -l 2 -s 2 -n 0 | grep "CPU usage" | tail -1 | sed -E 's/.* ([0-9.]+)% idle.*/\1/'; }
waitquiet() { for i in $(seq 1 120); do l=$(idle); awk "BEGIN{exit !($l > ${MINIDLE:-75})}" && return 0; sleep 8; done; echo "gave up waiting (idle $l)"; }
while read -r args; do
  [ -z "$args" ] && continue
  waitquiet
  echo "== $(date +%T) idle $(idle)% :: $args"
  env $args 2>&1 | grep -E '^\{"scenario":"(load|after|4 new|same 4 themes|2 new|scroll rail back)' 
done < "$1"
