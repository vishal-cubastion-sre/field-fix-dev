FROM art.t3.daimlertruck.com:443/osprey-docker-local/node:18-alpine
WORKDIR /app

# LibreOffice (headless) is required for generated DOCX/XLSX -> PDF previews
# used by /api/field-fixes/:id/documents/:type/preview. fontconfig + DejaVu/Liberation
# fonts ensure the rendered PDFs match the layout of the source templates.
# Skip the install by building with `--build-arg INSTALL_LIBREOFFICE=false` and the
# preview endpoint will gracefully fall back to streaming the DOCX/XLSX directly.
ARG INSTALL_LIBREOFFICE=true
RUN if [ "$INSTALL_LIBREOFFICE" = "true" ]; then \
      apk add --no-cache libreoffice ttf-dejavu ttf-liberation fontconfig curl && \
      fc-cache -fv ; \
    fi

# Or if you prefer to keep curl separate:
# RUN apk add --no-cache curl

COPY package.json package-lock.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3001

ENV NODE_OPTIONS="--max-old-space-size=2048"
ENV FIELD_FIX_DOC_GEN_LEGACY=""
CMD ["npm", "start"]
