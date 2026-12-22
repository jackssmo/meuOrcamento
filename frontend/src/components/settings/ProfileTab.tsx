import { useState, type FormEvent } from "react";
import { User, Shield, Lock, Check, Eye, EyeOff, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { api } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";

export function ProfileTab() {
  const { user, updateUser } = useAuth();
  const [profileName, setProfileName] = useState(user?.name ?? "");
  const [profileEmail, setProfileEmail] = useState(user?.email ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const handleUpdateProfile = async (e: FormEvent) => {
    e.preventDefault();

    if (!profileName.trim() || profileName.trim().length < 2) {
      toast.error("O nome deve ter no mínimo 2 caracteres.");
      return;
    }
    if (!profileEmail.trim() || !profileEmail.includes("@")) {
      toast.error("Informe um e-mail válido.");
      return;
    }
    if (!currentPassword) {
      toast.error("A senha atual é obrigatória para salvar alterações.");
      return;
    }
    if (newPassword && newPassword.length < 6) {
      toast.error("A nova senha deve ter no mínimo 6 caracteres.");
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      toast.error("A confirmação da nova senha não confere.");
      return;
    }

    try {
      setIsSavingProfile(true);
      const res = await api.put<{ id: number; name: string; email: string }>("/auth/profile", {
        name: profileName.trim(),
        email: profileEmail.trim(),
        currentPassword,
        newPassword: newPassword || undefined,
      });

      updateUser(res.data);
      setProfileName(res.data.name);
      setProfileEmail(res.data.email);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Perfil e dados de acesso atualizados com sucesso!");
    } catch (error) {
      const msg = isAxiosError(error) ? error.response?.data?.error : undefined;
      toast.error(msg || "Não foi possível atualizar o perfil.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card padding="lg">
          <form onSubmit={handleUpdateProfile} className="space-y-6">
            {/* Seção 1: Dados Pessoais */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <User className="w-4 h-4 text-[#236344]" />
                <h3 className="text-base font-bold text-[#1b2920]">
                  Dados Pessoais
                </h3>
              </div>
              <p className="text-xs text-[#64756a] mb-4">
                Atualize seu nome de exibição e e-mail vinculado ao login.
              </p>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                    Nome de Exibição
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="Seu nome completo"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344] transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                    E-mail de Acesso
                  </label>
                  <input
                    type="email"
                    required
                    value={profileEmail}
                    onChange={(e) => setProfileEmail(e.target.value)}
                    placeholder="seu.email@exemplo.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344] transition-all"
                  />
                </div>
              </div>
            </div>

            <hr className="border-[#ede7dc]" />

            {/* Seção 2: Alteração de Senha & Validação Obrigatória */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Lock className="w-4 h-4 text-[#236344]" />
                <h3 className="text-base font-bold text-[#1b2920]">
                  Segurança e Senha
                </h3>
              </div>
              <p className="text-xs text-[#64756a] mb-4">
                Para confirmar qualquer alteração cadastral, digite sua senha atual.
              </p>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                    Senha Atual <span className="text-[#b33a3a]">* (Obrigatória)</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPass ? "text" : "password"}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Digite sua senha atual para confirmar"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass(!showCurrentPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8a9990] hover:text-[#1b2920] transition-colors"
                    >
                      {showCurrentPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                      Nova Senha <span className="text-[#8a9990] font-normal">(Opcional)</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPass ? "text" : "password"}
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344] transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass(!showNewPass)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8a9990] hover:text-[#1b2920] transition-colors"
                      >
                        {showNewPass ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                      Confirmar Nova Senha
                    </label>
                    <input
                      type={showNewPass ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a nova senha"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344] transition-all"
                    />
                  </div>
                </div>

                {newPassword && confirmPassword && newPassword !== confirmPassword && (
                  <p className="text-xs text-[#b33a3a] font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    As novas senhas digitadas não coincidem.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#ede7dc]">
              <Button
                type="submit"
                variant="primary"
                leftIcon={<Check className="w-4 h-4" />}
                isLoading={isSavingProfile}
              >
                Salvar Alterações
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* Coluna Lateral: Dicas de Segurança e Resumo da Sessão */}
      <div className="space-y-5">
        <Card padding="md" className="space-y-3.5 bg-[#f4efe6]/60 border-[#ded7cb]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#eef7f2] text-[#236344] border border-[#c2ded0]">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[#1b2920]">
                Proteção de Dados
              </h4>
              <p className="text-xs text-[#64756a]">Criptografia segura</p>
            </div>
          </div>
          <p className="text-xs text-[#526358] leading-relaxed">
            Suas senhas são protegidas com salt e hash criptográfico bcrypt na camada de persistência. 
            Nunca compartilhe seus dados de acesso com terceiros.
          </p>
        </Card>

        <Card padding="md" className="space-y-3">
          <h4 className="text-xs font-bold text-[#4a5850] uppercase tracking-wider">
            Sessão Ativa
          </h4>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-[#ede7dc]">
              <span className="text-[#64756a]">Usuário ID:</span>
              <span className="font-semibold text-[#1b2920] tabular-nums">#{user?.id}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#ede7dc]">
              <span className="text-[#64756a]">Status da Conta:</span>
              <span className="font-bold text-[#1b6e44]">Ativa & Verificada</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#64756a]">Design System:</span>
              <span className="font-medium text-[#4a5850]">Verde & Bege v2.0</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
