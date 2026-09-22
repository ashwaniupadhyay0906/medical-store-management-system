FROM node:20-alpine

WORKDIR /app

# Install production dependencies inside the Railway image.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application source after dependencies are installed.
COPY . .

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
