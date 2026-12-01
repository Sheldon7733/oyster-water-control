import oyster from "@/assets/oyster.webp";
import openwater from "@/assets/openwater.webp";
import { ThemeToggle } from "./ThemeToggle";

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  return <div className={`brand-bar${size === "lg" ? " brand-bar-large" : ""}`}>
    <img className="brand-product" src={oyster} alt="OYSTER" />
    <img className="brand-company" src={openwater} alt="OpenWater.in — anyone. anywhere." />
    <ThemeToggle />
  </div>;
}
