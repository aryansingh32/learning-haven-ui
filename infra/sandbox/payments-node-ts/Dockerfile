FROM node:20-alpine

WORKDIR /opt/sandbox

COPY package.json /opt/sandbox/package.json

RUN npm install --no-audit --no-fund \
  && npm cache clean --force \
  && addgroup -g 10001 -S sandbox \
  && adduser -u 10001 -S -G sandbox -h /home/sandbox sandbox

COPY boot.sh /opt/sandbox/boot.sh

RUN mkdir -p /workspace /tmp/build /home/sandbox \
  && chmod -R a+rX /opt/sandbox \
  && chmod a+rx /opt/sandbox/boot.sh \
  && chmod a+rx /workspace \
  && chown -R sandbox:sandbox /workspace /home/sandbox

ENV NODE_PATH=/opt/sandbox/node_modules \
    PATH="/opt/sandbox/node_modules/.bin:${PATH}" \
    HOME=/tmp \
    TMPDIR=/tmp \
    PORT=3000

USER 10001:10001
WORKDIR /workspace

EXPOSE 3000

CMD ["/opt/sandbox/boot.sh"]
