import React from 'react'
// import {useState} from 'react'
import Sidebar from '../componets/Sidebar'
import ChatConatainer from '../componets/ChatConatainer'
import RightSidebar from '../componets/RightSidebar'
import { useContext } from 'react'
import { ChatContext } from '../../context/ChatContext'

const HomePage = () => {
    
  const {selectedUser} = useContext(ChatContext);

  return (
    <div  className="border w-full h-screen sm:px-[15%] sm:py-[5%]">
        <div className={`background-blur-xl border-2 border-gray-600 rounded-2xl overflow-hiden h-[100%] grid grid-cols-1 relative ${selectedUser ? 'md:grid-cols-[1fr_1.5fr_1fr] xl:grid-cols-[1fr_2fr_1fr]' : 'md:grid-cols-2'}`}>
            <Sidebar />
            <ChatConatainer />
            <RightSidebar />
        </div>

    </div>
  )
}

export default HomePage