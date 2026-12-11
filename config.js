// The hub's database address and its public key (Supabase: Project Settings > API Keys: the "publishable" key).
// The publishable key is meant to be public: the database's rules decide what each signed-in person sees.
// Never put a secret key (sb_secret_...) or the legacy "service_role" key here.
window.HUB_CONFIG = {
  url: "https://zwxytgpqcktiwzveafpb.supabase.co",
  anonKey: "sb_publishable_EcKzjscgMRclO6LYSoQpqg_HQV4hue2",
};
