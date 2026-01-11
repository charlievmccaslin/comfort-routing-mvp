# Cloud Run-friendly container
FROM node:20-slim

WORKDIR /app

# Install deps first (better caching)
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

# Copy source and build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["node", "dist/server.js"]
