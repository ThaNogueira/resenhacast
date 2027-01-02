#!/bin/sh
# Read-only Linux host sample. No room names, peers, addresses, keys or logs.
set -eu
seconds=${1:-30}
case "$seconds" in ''|*[!0-9]*) echo 'Use 5 a 300 segundos.' >&2; exit 2;; esac
[ "$seconds" -ge 5 ] && [ "$seconds" -le 300 ] || exit 2
snapshot() {
  awk '
    /^Udp: / && ++n==1 {for (i=2;i<=NF;i++) name[i]=$i; next}
    /^Udp: / && n==2 {
      for (i=2;i<=NF;i++)
        if(name[i]~/^(InDatagrams|OutDatagrams|InErrors|RcvbufErrors|SndbufErrors|InCsumErrors)$/)
          print "udp." name[i],$i
    }' /proc/net/snmp
  awk '/^cpu / {printf "cpu.total %.0f\ncpu.idle %.0f\ncpu.steal %.0f\n",$2+$3+$4+$5+$6+$7+$8+$9,$5+$6,$9}' /proc/stat
  awk 'NR>2 && $1!="lo:" {rx+=$2;tx+=$10;rdrop+=$5;tdrop+=$13}
       END {printf "net.rx %.0f\nnet.tx %.0f\nnet.rxDrop %.0f\nnet.txDrop %.0f\n",rx,tx,rdrop,tdrop}' /proc/net/dev
}
date -u '+UTC %F %T'
echo 'Amostra agregada do host. Inclui outros serviços e interfaces virtuais.'
if command -v docker >/dev/null 2>&1; then
  docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}} {{.NetIO}}' 2>/dev/null |
    awk 'tolower($1)~/^(resenhacast|livekit|vps-livekit-[0-9]+)$/'
fi
awk '/^MemAvailable:/ {print "MemAvailable KiB",$2}' /proc/meminfo
before=$(snapshot)
sleep "$seconds"
after=$(snapshot)
printf '%s\n--\n%s\n' "$before" "$after" | awk '
  /^--$/ {second=1;next}
  !second {a[$1]=$2;next}
  $1 in a {delta[$1]=$2-a[$1]}
  END {
    if(delta["cpu.total"]>0) printf "CPU busy %.1f%%  steal %.1f%%\n",
      100*(1-delta["cpu.idle"]/delta["cpu.total"]),100*delta["cpu.steal"]/delta["cpu.total"]
    for (i in delta) if(i!~/^cpu\./) printf "%s delta %.0f\n",i,delta[i]
  }'
date -u '+UTC %F %T'
