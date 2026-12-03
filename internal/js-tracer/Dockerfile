FROM node:22-alpine
COPY runner.cjs /opt/algotrace/runner.cjs
ENTRYPOINT ["node", "--max-old-space-size=64", "/opt/algotrace/runner.cjs"]
