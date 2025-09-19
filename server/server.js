import express from "express";
import "dotenv/config";
import cors from "cors";
import http from "http";
import { connect } from "http2";
import { connetDB } from "./lib/db.js";
import userRouter from "./routes/Userroutes.js";
import messageRouter from "./routes/MessageRoutes.js";

// real time talk with browser socket.io 
import { Server } from "socket.io";

// create Express app and http server 

const app = express();
const server = http.createServer(app);

//@@@@@ now create socket.io server there ....######@@@@@####

export const io = new Server(server,{
    cors: {origin: "*"}
})

// store online users 
export const userSocketMap ={}; //{userid : socketid}

// socket connection handler 

io.on("connection", (socket) =>{
    const userId = socket.handshake.query.userId;
    console.log( "User connceted Ho JA ", userId);


      if(userId){ // if user is logged in 
        userSocketMap[userId] = socket.id; // store socket id in map 
      }

    //   Emits online users to all connected clients 

    io.emit("getOnlineUsers", Object.keys(userSocketMap));

    socket.on("disconnect" , () =>{
        console.log("User Disconnected ", userId);
        delete userSocketMap[userId];
        io.emit("getOnlineUsers", Object.keys(userSocketMap));
    })


})


// nmiddleware  set kare ab 
app.use(express.json({limit: "4mb"}));
app.use(cors());


// routs 

app.use("/api/status", (req,res) =>
res.send("Server is running"));

app.use("/api/auth", userRouter);
app.use("/api/messages", messageRouter);



// Connect to mongoDB 
await connetDB();




// start server 
const port = process.env.PORT || 8080;
server.listen(port, () => console.log(`Server is running on port ${port}`));