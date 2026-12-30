# syntax=docker/dockerfile:1

# Dockerfile for running and updating snapshots locally and on CI
FROM mcr.microsoft.com/playwright:v1.44.1-jammy AS playwright
WORKDIR /work/

# Install a minimal font package so rendering is closer to GH Actions runners.
RUN set -eux; \
    apt-get update; \
    apt-get install --no-install-recommends --yes fonts-dejavu-core; \
    rm -rf /var/lib/apt/lists/*

RUN fc-list : family;

# Copy just the .nvmrc first and install nvm/node/npm first as these will change the least often
# https://docs.docker.com/build/cache/
COPY .nvmrc .

# nvm needs to be run in a bash shell
SHELL ["/bin/bash", "--login", "-c"]  
# The default `.bashrc` bails on the first line if not in interactive shell. 
# We can just empty it so that the nvm install below will actually run when sourcing 
# `.bashrc`  
RUN echo "" > /root/.bashrc  
# Retry transient errors from raw.githubusercontent.com. -f so an HTTP error page is never run, and
# download to a file (not a pipe) so curl can discard a partial download before retrying.
RUN curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 -o /tmp/nvm-install.sh https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.3/install.sh \
    && bash /tmp/nvm-install.sh \
    && rm /tmp/nvm-install.sh
RUN source /root/.bashrc && nvm install

# Now clobber the default node installed by the playwright
# image so that the commands in docker compose entrypoint will 
# also use the correct version of node without running in bash
RUN ln -s $(which node) /usr/local/bin/nodejs
RUN ln -s $(which node) /usr/local/bin/node
RUN ln -s $(which npm) /usr/local/bin/npm

# Confirm node version is correct for debugging
RUN node --version

RUN npm install @playwright/test@1.44.1
COPY playwright.config.ts .
COPY playwright-docker.config.ts .
