import { deleteE2eUsers } from "./helpers/session";

export default async function globalTeardown() {
  await deleteE2eUsers();
}
