#!/usr/bin/env bash
c=$1; m=$(comm -12 <(git rev-list --ancestry-path $c..origin/main | sort) <(git rev-list --first-parent $c..origin/main | sort) | xargs -r git log --no-walk --format='%ct %s' | sort -n | head -1); echo "$m" | grep -oE 'pull request #[0-9]+' | grep -oE '#[0-9]+'
