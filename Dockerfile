FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY client ./client
COPY src ./src
ENV PORT=3000 DATA_DIR=/data
VOLUME /data
EXPOSE 3000
CMD ["node","server/server.js"]
