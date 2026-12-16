import { render } from "preact";
import { AdminApp } from "./AdminApp";
import "./styles/tokens.css";

render(<AdminApp />, document.getElementById("admin-app")!);
