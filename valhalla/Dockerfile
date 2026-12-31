# where2Go – Valhalla (Routing) und Datenaufbau im selben Image
FROM ghcr.io/valhalla/valhalla:3.9.3@sha256:cf618ccafdead96829282acc81a70aa00947c2f28ddcf118f0194acf2fbc7e9d

RUN apt-get update \
    && apt-get install -y --no-install-recommends osmium-tool=1.16.0-1build1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin w2g

COPY build-data.sh /usr/local/bin/w2g-build-data
COPY run-service.sh /usr/local/bin/w2g-service
COPY poly2geojson.py slope_test.py /usr/local/lib/w2g/
RUN chmod 0755 /usr/local/bin/w2g-build-data /usr/local/bin/w2g-service

# Betrieb ohne root (der Datenaufbau läuft als root, weil er ins Volume schreibt)
CMD ["/usr/local/bin/w2g-service"]
