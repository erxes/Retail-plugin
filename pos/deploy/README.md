# POS hub on a shop computer

One hub per shop. It sells while the internet is down, issues eBarimt receipts through the shop's
PosAPI, and sends orders to erxes when it is back online.

## Set up

1. Install Docker: Docker Desktop on Windows or macOS, Docker Engine on Linux.
2. Install PosAPI 3.0 from the tax office on the same computer and check it answers at
   `http://localhost:7080`.
3. In erxes, open the POS's settings:
   - Payments card: pick an eBarimt config for this shop's PosAPI. In Settings › eBarimt, set its
     PosAPI address to `http://host.docker.internal:7080`: the hub runs in Docker, so `localhost`
     would point at the hub itself. Only this shop's hub can reach that address, so keep the
     config for this shop's POSes.
   - Token: issue the POS token and keep it for step 6.
4. Put `compose.yaml` from this folder in a folder on the computer, with a `.env` next to it:

   ```sh
   RETAIL_URL=https://retail.example.com
   ```

   `RETAIL_URL` is the retail plugin's public address (its `PUBLIC_URL`).

5. Start the hub in that folder:

   ```sh
   docker compose up -d
   ```

6. Open `http://<computer's address>:3489` on the till and paste the POS token on the first screen.
   Other devices in the shop (kitchen screen, waiting screen) open the same address.

## Update

```sh
docker compose pull && docker compose up -d
```

`HUB_TAG` in `.env` pins one build (`sha-<12 characters>`); without it the hub runs `main`.
Orders stay in the `hub-data` volume across updates.

## Check

- `docker compose ps`: the hub is `healthy`.
- `docker compose logs --tail 100 hub`: sync and eBarimt errors.
- An eBarimt receipt that failed (PosAPI off or refusing) stays on the order: send it again from
  the order's detail in History.

## Not yet

A Windows installer that sets up the hub without Docker.
