FROM node:20-alpine

RUN apk add --no-cache \
    ca-certificates \
    curl \
    fontconfig \
    font-liberation \
    freetype \
    graphite2 \
    harfbuzz \
    icu-libs \
    libgcc \
    libstdc++ \
    && fc-cache -f \
    && curl -fsSL https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.15.0/tectonic-0.15.0-x86_64-unknown-linux-musl.tar.gz \
       | tar -xz -C /usr/local/bin \
    && chmod +x /usr/local/bin/tectonic \
    && tectonic --version

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY template.tex index.js ./

# Compilación de prueba durante el build para pre-cachear los paquetes .sty y fuentes en la imagen
RUN node -e "const fs = require('fs'); const tpl = fs.readFileSync('/app/template.tex', 'utf8'); const sample = '\\\\thispagestyle{cover}\\\\twCoverBackdrop\\\\begin{twCard}{Portada}{Hoy}\\\\twMetaBar{Autor: Prueba}\\\\twRatingBar{9}{10}\\\\end{twCard}\\\\clearpage\\\\twSectionHeader{Prueba}{Cache}{1 registro}\\\\begin{twCard}{Entrada}{Hoy}Hola \\\\textbf{mundo} \\\\uline{subrayado} \\\\sout{tachado} \\\\twInlineCode{codigo} \\\\href{https://example.com}{link} \\\\textquotedbl{}a\\\\textquotedbl{} “b” «c» \\\\textquotesingle{}d\\\\textquotesingle{}\\\\begin{itemize}\\\\item Uno\\\\end{itemize}\\\\twQuote{Cita}\\\\twCodeBlock{linea 1\\\\\\\\linea 2}\\\\end{twCard}\\\\begin{twCardLong}{Larga}{Hoy}Texto largo\\\\end{twCardLong}'; fs.writeFileSync('/tmp/warmup.tex', tpl.replace('%%CONTENIDO_DIARIO%%', sample));" \
    && tectonic --outdir /tmp /tmp/warmup.tex \
    && rm -f /tmp/warmup.tex /tmp/warmup.pdf

ENV PORT=8080
EXPOSE 8080

CMD ["node", "index.js"]
