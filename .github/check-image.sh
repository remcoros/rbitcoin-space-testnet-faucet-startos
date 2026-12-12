#!/usr/bin/env bash
# Release builds must pull the reviewed two-platform image without credentials.
set -euo pipefail
spec=startos/manifest/image.json
revision=$(jq -er '.revision | select(test("^[0-9a-f]{40}$"))' "$spec")
ref=$(jq -er 'select(.source | keys == ["dockerTag"]) | .source.dockerTag' "$spec") || {
    echo 'Set the published faucet image and its index digest before releasing.' >&2
    exit 1
}
[[ "$ref" =~ ^ghcr\.io/remcoros/rbitcoin-space-testnet-faucet:[0-9]+\.[0-9]+\.[0-9]+-[1-9][0-9]*@sha256:[0-9a-f]{64}$ ]] || {
    echo 'Expected a versioned Testnet5 faucet image pinned by SHA-256.' >&2
    exit 1
}

index=$(mktemp)
trap 'rm -f "$index"' EXIT
skopeo inspect --raw --no-creds "docker://${ref%@*}" > "$index"
printf '%s  %s\n' "${ref##*@sha256:}" "$index" | sha256sum --check
jq -e --arg rev "$revision" '
    .annotations["org.opencontainers.image.revision"] == $rev and
    .annotations["org.opencontainers.image.source"] == "https://github.com/remcoros/rbitcoin-space" and
    (.manifests | map(.platform | .os + "/" + .architecture) | sort == ["linux/amd64", "linux/arm64"])
' "$index" >/dev/null
for arch in amd64 arm64; do
    skopeo --override-arch "$arch" inspect --no-creds --no-tags "docker://${ref%%:*}@${ref#*@}" |
        jq -e --arg arch "$arch" --arg rev "$revision" '
            .Architecture == $arch and .Labels["org.opencontainers.image.revision"] == $rev
        ' >/dev/null
done
