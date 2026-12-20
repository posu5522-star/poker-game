#!/bin/bash
# args: N ST LM seed
cd "$(dirname "$0")"
N=$1; ST=$2; LM=$3
r=$(ST=$ST LM=$LM timeout 300 node runbot.js 1 $((N-1)) | tail -1)
echo "$N $ST $LM $r"
