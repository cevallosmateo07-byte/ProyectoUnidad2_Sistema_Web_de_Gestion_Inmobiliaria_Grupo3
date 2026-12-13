FROM node:24

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
COPY scripts ./scripts
COPY test ./test

# Volumen de archivos subidos: fuera de cualquier raíz pública y propiedad del usuario sin privilegios
RUN mkdir -p /app/archivos && chown node:node /app/archivos

USER node
EXPOSE 3000
CMD ["node", "src/servidor.js"]
