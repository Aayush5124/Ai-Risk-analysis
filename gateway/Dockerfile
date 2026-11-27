FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN mkdir -p data && chown -R node /app
USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
