import { render } from "preact";
import { AdminApp } from "./AdminApp";
import "./styles/tokens.css";

document.documentElement.classList.add("admin-mode");
render(<AdminApp />, document.getElementById("admin-app")!);
