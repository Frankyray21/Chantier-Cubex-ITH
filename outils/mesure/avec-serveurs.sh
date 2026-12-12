#!/bin/bash
# avec-serveurs.sh <port>:<dossier> [<port>:<dossier> ...] -- commande...
# Sert chaque dossier sur 127.0.0.1 le temps de la commande seulement, puis arrête les serveurs lancés ici (par leur
# numéro de processus) : aucun serveur ne reste en route après une mesure.
#   outils/mesure/avec-serveurs.sh 8790:. -- node outils/mesure/demarrage.cjs 8790 tab 4
pids=(); ports=()
while [ $# -gt 0 ] && [ "$1" != "--" ]; do
  port="${1%%:*}"; dir="${1#*:}"
  python3 -m http.server "$port" --bind 127.0.0.1 --directory "$dir" >/dev/null 2>&1 &
  pids+=($!); ports+=("$port")
  shift
done
shift
trap 'kill "${pids[@]}" 2>/dev/null; wait "${pids[@]}" 2>/dev/null' EXIT
# attend que chaque serveur réponde (10 s au plus)
for port in "${ports[@]}"; do
  for i in $(seq 100); do
    if curl -s -o /dev/null --noproxy '*' "http://127.0.0.1:${port}/index.html"; then break; fi
    sleep 0.1
  done
done
"$@"
