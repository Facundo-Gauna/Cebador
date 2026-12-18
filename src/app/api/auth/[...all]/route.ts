import { getAuth } from "@/server/auth";
import { getEnv } from "@/server/env";

const handler = (req: Request) => getAuth(getEnv()).handler(req);

export { handler as GET, handler as POST };
