FROM node:20-alpine

WORKDIR /opt/tester

COPY package.json /opt/tester/package.json

RUN npm install --omit=dev --no-audit --no-fund --fetch-retries=5 --fetch-retry-mintimeout=2000 --maxsockets=4 \
  && npm cache clean --force \
  && addgroup -g 10002 -S tester \
  && adduser -u 10002 -S -G tester -h /home/tester tester

COPY run-tests.mjs /opt/tester/run-tests.mjs

RUN mkdir -p /home/tester \
  && chmod -R a+rX /opt/tester \
  && chown -R tester:tester /home/tester

ENV HOME=/tmp \
    TMPDIR=/tmp

USER 10002:10002

CMD ["node", "/opt/tester/run-tests.mjs"]
