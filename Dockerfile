FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js chests.js questions.json ./
COPY public ./public
USER node
EXPOSE 3000
# Set PUBLIC_URL at runtime so the QR code points to the reachable address, not the container IP
CMD ["node", "server.js"]
