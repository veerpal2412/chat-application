import express from "express";
import { getMessages, getUsersForSidebar, markMesaageAsSeen, sendMessage } from "../controllers/messageController.js";
import { protectRoute } from "../middleware/auth.js";

const messageRouter = express.Router();

messageRouter.get("/users", protectRoute, getUsersForSidebar);
messageRouter.get("/:id", protectRoute, getMessages);
messageRouter.get("/mark/:id", protectRoute, markMesaageAsSeen);
messageRouter.post("/send/:id", protectRoute, sendMessage);

export default messageRouter;