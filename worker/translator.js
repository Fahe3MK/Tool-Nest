cf init toolnest-translate && \
  cd toolnest-translate && \
  git init -b main && \
  git add -A && \
  git commit -m 'Initial commit' && \
  ARTIFACTS_TOKEN=$(cf artifacts namespaces tokens create default --repo toolnest-translate --scope write --ttl 3600 \
    | node -pe 'JSON.parse(require("fs").readFileSync(0)).plaintext' 2>/dev/null) && \
  { git remote add cloudflare https://a5364b83ecd6c2a39a9bec65151d0dbc.artifacts.cloudflare.net/git/default/toolnest-translate.git 2>/dev/null || git remote set-url cloudflare https://a5364b83ecd6c2a39a9bec65151d0dbc.artifacts.cloudflare.net/git/default/toolnest-translate.git; } && \
  git -c "http.extraHeader=Authorization: Bearer $ARTIFACTS_TOKEN" push -u cloudflare HEAD:main
