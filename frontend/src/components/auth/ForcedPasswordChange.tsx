import { useAuth } from "../../context/AuthContext";
import AuthLayout, { INK } from "./AuthLayout";
import ChangePasswordForm from "./ChangePasswordForm";

/** Shown right after logging in with a temporary password (new account
 * or a reset by the owner). The server refuses every other request
 * until this is done, so there is nothing to skip to. */
export default function ForcedPasswordChange() {
  const { user, logout } = useAuth();
  return (
    <AuthLayout onBack={() => void logout()} backLabel="Keluar">
      <h1 className="text-2xl font-bold leading-tight" style={{ color: INK }}>
        Buat password Anda sendiri
      </h1>
      <p className="mt-2 text-base" style={{ color: INK }}>
        Halo <span className="font-semibold">{user?.displayName}</span>, Anda masuk dengan password
        sementara. Ganti dulu dengan password yang hanya Anda yang tahu.
      </p>
      <div className="mt-6">
        <ChangePasswordForm forced />
      </div>
    </AuthLayout>
  );
}
