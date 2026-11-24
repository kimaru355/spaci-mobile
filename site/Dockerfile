# Built by the kimaru-server dashboard (project root directory: site). Serves the prebuilt download page,
# APK and latest.json from dist/ (produced by `node scripts/build-site.mjs`) on port 80.
FROM docker.io/library/nginx:1.29-alpine
COPY dist/ /usr/share/nginx/html/
