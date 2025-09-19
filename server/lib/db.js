import mongoose from "mongoose";

// function to connet mongosb 

export const connetDB = async () =>{ 
    try{

        mongoose.connection.on('connected', () => console.log('MongoDB is connected'));
         await mongoose.connect(`${process.env.MONGO_URI}`);  

    } catch(error){
        console.log(error);

    }
    
}