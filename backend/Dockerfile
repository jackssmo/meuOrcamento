FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

# Compila o TypeScript caso exista script "build" no package.json
RUN npm run build --if-present

EXPOSE 3333

CMD ["npm", "run", "dev"]