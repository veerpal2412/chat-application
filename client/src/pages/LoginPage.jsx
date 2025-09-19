import React, { useState } from 'react'
import assets from '../assets/assets'
import { useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';

const LoginPage = () => {
  const [currState, setCurrState] = useState("Sign up");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState("");
  const [isDataSubmitted, setIsDataSubmitted] = useState(false);

  const { login } = useContext(AuthContext);

  const onSubmitHnadler = (event) => {
    event.preventDefault();
    if (currState === "Sign up" && !isDataSubmitted) {
      setIsDataSubmitted(true);
      return;
    }
    login(currState === "Sign up" ? "signup" : "login", { fullName, email, password, bio });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-emerald-900 to-black flex items-center justify-center gap-8 sm:justify-evenly max-sm:flex-col">
      {/* left side logo */}
      <img src={assets.logo_big} alt="logo" className="w-[min(30vh,250px)] drop-shadow-2xl" />

      {/* right side form */}
      <form
        onSubmit={onSubmitHnadler}
        className="border-2 bg-white/10 text-white border-emerald-600 p-6 flex flex-col gap-6 rounded-xl shadow-2xl backdrop-blur-xl w-full max-w-md"
      >
        <h2 className="font-semibold text-2xl flex justify-between items-center text-emerald-300">
          {currState}
          {isDataSubmitted && (
            <img
              onClick={() => setIsDataSubmitted(false)}
              src={assets.arrow_icon}
              alt="back"
              className="w-5 cursor-pointer hover:scale-110 transition-transform"
            />
          )}
        </h2>

        {/* Full Name (only on signup before bio) */}
        {currState === "Sign up" && !isDataSubmitted && (
          <input
            onChange={(e) => setFullName(e.target.value)}
            value={fullName}
            type="text"
            className="p-3 bg-black/20 border border-emerald-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 placeholder-gray-400"
            placeholder="Full Name"
            required
          />
        )}

        {/* Email + Password */}
        {!isDataSubmitted && (
          <>
            <input
              onChange={(e) => setEmail(e.target.value)}
              value={email}
              type="email"
              className="p-3 bg-black/20 border border-emerald-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 placeholder-gray-400"
              placeholder="Email"
              required
            />
            <input
              onChange={(e) => setPassword(e.target.value)}
              value={password}
              type="password"
              className="p-3 bg-black/20 border border-emerald-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 placeholder-gray-400"
              placeholder="Password"
              required
            />
          </>
        )}

        {/* Bio (on signup second step) */}
        {currState === "Sign up" && isDataSubmitted && (
          <textarea
            onChange={(e) => setBio(e.target.value)}
            value={bio}
            rows={4}
            className="p-3 bg-black/20 border border-emerald-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 placeholder-gray-400"
            placeholder="Provide Bio"
          ></textarea>
        )}

        {/* Button */}
        <button
          type="submit"
          className="py-3 bg-gradient-to-r from-emerald-400 via-green-500 to-teal-500 hover:opacity-90 transition-all text-white font-medium rounded-md shadow-lg"
        >
          {currState === "Sign up" ? "Create Account" : "Login"}
        </button>

        {/* Terms */}
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <input type="checkbox" className="accent-emerald-500" />
          <p>Agree to the terms of use & privacy policy.</p>
        </div>

        {/* Switch login/signup */}
        <div className="flex flex-col gap-2 text-sm">
          {currState === "Sign up" ? (
            <p className="text-gray-400">
              Already have an account?{" "}
              <span
                onClick={() => { setCurrState("Login"); setIsDataSubmitted(false); }}
                className="font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Login here
              </span>
            </p>
          ) : (
            <p className="text-gray-400">
              Create an account?{" "}
              <span
                onClick={() => { setCurrState("Sign up"); }}
                className="font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Click here
              </span>
            </p>
          )}
        </div>
      </form>
    </div>
  );
};

export default LoginPage;
