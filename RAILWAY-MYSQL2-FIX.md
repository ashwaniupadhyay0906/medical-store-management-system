# Railway fix: mysql2/promise

The Railway crash `Cannot find module 'mysql2/promise'` occurred because Railway
used the repository Dockerfile. The old Dockerfile copied the project into the
image but did not run `npm install`/`npm ci`.

The Dockerfile now:
1. Copies package.json + package-lock.json.
2. Runs `npm ci --omit=dev`.
3. Copies the application source.
4. Starts the app with `npm start`.

`mysql2` is already declared in package.json and package-lock.json.
