FROM node:22-slim

WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY studio ./studio
COPY doubt-kit ./doubt-kit
COPY mistake-museum ./mistake-museum
COPY recipes ./recipes
COPY assets ./assets
COPY wishbench ./wishbench
COPY pipeline ./pipeline

ENV PORT=8080
EXPOSE 8080

# Zero-dependency Wishsmith Studio + DoubtKitGuard API on Google Cloud Run
CMD ["sh", "-c", "node ./bin/wishsmith.mjs studio --port ${PORT:-8080}"]
