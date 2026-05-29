FROM art.t3.daimlertruck.com:443/osprey-docker-local/node:18-alpine

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --only=production

COPY . .

EXPOSE 3001

# Cap V8's old-generation heap explicitly. The legacy CSV importer
# streams ~600 k VIN rows per run and previously OOM-killed the pod
# around 270 k rows. The accumulators in phase 10 are now O(field-fix)
# instead of O(VIN), but giving V8 some head-room avoids re-introducing
# the same class of failure if a future phase grows its working set.
ENV NODE_OPTIONS="--max-old-space-size=2048"

CMD ["npm", "start"]
