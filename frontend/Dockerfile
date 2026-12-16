FROM nginx:1.30.9

# Solo se copian los archivos públicos; la configuración no queda dentro de la raíz servida.
RUN rm -f /usr/share/nginx/html/*
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/index.html
COPY favicon.svg /usr/share/nginx/html/favicon.svg
COPY css /usr/share/nginx/html/css
COPY js /usr/share/nginx/html/js
COPY paginas /usr/share/nginx/html/paginas
