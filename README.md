<p align="center">
  <img src="src/public/images/degoog-logo.png" alt="Degoog Logo" width="100">
  <br />
  <h1 align="center">degoog</h1><br/>
</p>

Search aggregator that queries multiple engines and shows results in one place. You can add custom search engines, bang-command plugins, slot plugins (query-triggered panels above/below results or in the sidebar), and transports (custom HTTP fetch strategies like curl, FlareSolverr, or your own). The dream was to eventually have a user made marketplace for plugins/engines, and there's now a whole ecosystem of them, check out the [community extensions](https://degoog-org.github.io/community-extensions).

Please check the [documentation](https://degoog-org.github.io/docs/) before raising issues, your questions may already have been answered.

---

<p align="center">
  <a href="https://discord.gg/invite/mMuk2WzVZu">
    <img width="40" src="https://skills.syvixor.com/api/icons?i=discord">
  </a>
  <br />
  <i>Join our discord community</i>
  <br />
</p>

---

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="screenshots/home-dark.png">
    <img width="800" src="screenshots/home-light.png">
  </picture>
  <br />
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="screenshots/search-dark.png">
    <img width="800" src="screenshots/search-light.png">
  </picture>
</div>

## Run

By default the app will bind every interface (`0.0.0.0`) on port `4444` with user `1000:1000`, please check the [documentation](https://degoog-org.github.io/docs/environment-variables.html) for a comprehensive list of env variables and various nuances.

```bash
mkdir -p ./data
sudo chown -R 1000:1000 ./data
```

<details>
<summary>Docker Compose</summary>

Ready-to-use compose files live in [`docker-compose-examples/`](docker-compose-examples/). Pick the one that fits:

| File                                                   | What it runs                                             | When to use                                                                                              |
| :----------------------------------------------------- | :------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| [`simple.yml`](docker-compose-examples/simple.yml)     | degoog only                                              | Personal use, low-traffic                                                                                |
| [`valkey.yml`](docker-compose-examples/valkey.yml)     | degoog + Valkey                                          | Multi-replica or public instance with shared cache keeps settings and invalidation in sync               |
| [`postgres.yml`](docker-compose-examples/postgres.yml) | degoog + Postgres                                        | Busy public instance with a large indexer - Postgres scales concurrent writes and FTS better than SQLite |
| [`full.yml`](docker-compose-examples/full.yml)         | degoog + Valkey + Postgres                               | High-traffic public instance - both shared cache and scalable indexer                                    |
| [`mcp.yml`](docker-compose-examples/mcp.yml)           | degoog + [degoog-mcp](https://github.com/degoog-org/mcp) | Exposing Degoog to LLMs / MCP clients (Claude, Cursor, llama.cpp) next to the web UI                     |

</details>

<details>
<summary>Inline podman</summary>

```bash
# Set DEGOOG_SETTINGS_PASSWORDS before exposing this instance to the internet -
# an unlocked instance lets anyone install extensions, which runs code on the server.
podman run -d --name degoog -p 4444:4444 -v ./data:/app/data:Z -e DEGOOG_SETTINGS_PASSWORDS=changeme --restart unless-stopped ghcr.io/degoog-org/degoog:latest
```

</details>

<details>
<summary>Podman Quadlet Container File</summary>

```yaml
[Unit]
Description=Degoog selfhosted search aggregator
Wants=network-online.target
After=network-online.target

[Container]
Image=ghcr.io/degoog-org/degoog:latest
AutoUpdate=registry
ContainerName=degoog
Environment=TZ=<Country/City>
Environment=PUID=1000
Environment=PGID=1000
# Set a password before exposing this instance to the internet - an unlocked
# instance lets anyone install extensions, which runs code on the server.
Environment=DEGOOG_SETTINGS_PASSWORDS=changeme
# Environment=DEGOOG_PUBLIC_INSTANCE=true # Add if public
# Environment=DEGOOG_BASE_URL=https://search.example.com # Add if behind a reverse proxy, so links such as /opensearch.xml use https
UIDMap=+%U:@%U
Volume=<Path to config>:/app/data:Z
PublishPort=4444:4444
Network=degoog

[Service]
Restart=always

[Install]
WantedBy=default.target
```

</details>

<details>
<summary>Inline docker</summary>

```bash
# Set DEGOOG_SETTINGS_PASSWORDS before exposing this instance to the internet -
# an unlocked instance lets anyone install extensions, which runs code on the server.
docker run -d --name degoog -p 4444:4444 -v ./data:/app/data -e DEGOOG_SETTINGS_PASSWORDS=changeme --restart unless-stopped ghcr.io/degoog-org/degoog:latest
```

To keep the password out of the environment, put it in a file (a Docker or Kubernetes secret, for example) and set `DEGOOG_SETTINGS_PASSWORDS_FILE` to its path instead. The file holds the same comma-separated list. `DEGOOG_SETTINGS_PASSWORDS` wins if both are set.

</details>

<details>
<summary>NixOS Module</summary>

Degoog has a Nix flake including a package and NixOS module. Add it to your flake's `inputs`:

```nix
degoog = {
  url = "github:degoog-org/degoog";
  inputs.nixpkgs.follows = "nixpkgs";
};
```

Then, import and configure the module:

```nix
imports = [ inputs.degoog.nixosModules.default ];

services.degoog = {
  enable = true;
  configurePostgres = true;

  environment = {
    DEGOOG_UNIX_SOCKET = "/var/run/degoog/degoog.sock";
	# Other environment variables can be found at https://degoog-org.github.io/docs/environment-variables.html
  };

  # Other option definitions can be found at https://github.com/degoog-org/degoog/blob/main/third-party/nix/module.nix
};
```

</details>

<details>
<summary>Run natively</summary>

You'll need a `.env` file for your env variables and the following required dependencies:

- [bun](https://bun.sh)
- [git](https://git-scm.com)
- [curl](https://curl.se)

```bash
git clone https://github.com/degoog-org/degoog.git
cd degoog
bun install
bun run build
bun run start
```

**note**: If HTTPS requests fail with certificate errors, install the `ca-certificates` package

</details>

<details>
<summary>Proxmox VE Script</summary>

The community Proxmox script exists, but it is currently marked as in development and not recommended for production use:

https://community-scripts.org/scripts/degoog

</details>

<p align="center">
  <br />
  <a href="https://www.buymeacoffee.com/fccview">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy me a coffee" width="150">
  </a>
</p>

## Public instances

Some amazing people around the web decided to make their degoog instances available for everyone to use, and they 100% deserve a shout-out! Check out the full list [here](https://degoog-org.github.io/uptime)

## Store repositories

Aside from the official store repo community members have been working hard on their own plugins and been sharing them with everyone who wants to enhance their degoog experience. **You can find a bunch of them [here](https://degoog-org.github.io/community-extensions)**.

_**Note:** These have only been INITIALLY vetted, there is no way for me to keep an eye on them once they have been added to the community store repo. It's your own responsibility to make sure what you install on your system is safe._

## Ecosystem

degoog is the core, everything else lives in its own repo under [degoog-org](https://github.com/degoog-org).

| repo                                                                      | what it is                                                                                                             |
| :------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------- |
| [community-extensions](https://degoog-org.github.io/community-extensions) | Showcase of store repos made by the community, add yours with a PR                                                     |
| [mcp](https://github.com/degoog-org/mcp)                                  | Official MCP server, gives Claude, Cursor, llama.cpp and friends search tools backed by your own instance              |
| [cli](https://github.com/degoog-org/cli)                                  | Scaffold new extensions and search your instance from the terminal                                                     |
| [dedoodles](https://github.com/degoog-org/dedoodles)                      | Community made logos for special days. Totally not inspired by any major corporation. No AI art, ever                  |
| [uptime](https://degoog-org.github.io/uptime)                             | Uptime history for every public instance, runs on GitHub Actions because I'm a cheap bastard and won't pay for hosting |

## Documentation

Full customisation guide (plugins, themes, engines, transports, store, settings gate, aliases, env): **[documentation](https://degoog-org.github.io/docs)**.

<img width="800" src="https://raw.githubusercontent.com/degoog-org/degoog/assets/locales-progress.svg" alt="Locale translation progress">

## Little shoutout

This project would have never existed if the amazing [searxng](https://github.com/searxng/searxng) developers hadn't had the idea first. This is my take on a heavily customisable search aggregrator, it's meant to be a more modular lighter alternative, you can add as much as you want to it, but the core will stay as simple as it gets.

Alternatives are what make the internet a fun place, let me share a few other aggregators you may want to try out, the beauty of open source is that there's no competition (or at least there shouldn't be, none of us do this shit for money after all).

| name       | repo                                 |
| :--------- | :----------------------------------- |
| searxng    | https://github.com/searxng/searxng   |
| 4get       | https://git.lolcat.ca/lolcat/4get    |
| OmniSearch | https://git.bwaaa.monster/omnisearch |
| LibreY     | https://github.com/Ahwxorg/LibreY    |

[![Star History Chart](https://star-history.dera.page/svg?repos=degoog-org/degoog&type=date&legend=top-left)](https://star-history.dera.page/#degoog-org/degoog&type=date&legend=top-left)
