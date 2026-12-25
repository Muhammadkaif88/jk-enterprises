import ErpIcon from "./components/ErpIcon";
import { useEffect, useState } from "react";

export default function CompanyProfileWorkspace({
  selectedCompanyInfo = null,
  handleAction,
  isAdmin = false,
  role = "admin"
}) {
  const isEditable = isAdmin || role === "admin";

  const [formData, setFormData] = useState({});
  const [logoPreview, setLogoPreview] = useState("");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [localLogoChanged, setLocalLogoChanged] = useState(false);

  useEffect(() => {
    if (selectedCompanyInfo) {
      setFormData({
        name: selectedCompanyInfo.name || "",
        logo: selectedCompanyInfo.logo || "",
        businessType: selectedCompanyInfo.businessType || "Private Limited",
        description: selectedCompanyInfo.description || "",
        email: selectedCompanyInfo.email || "",
        phone: selectedCompanyInfo.phone || "",
        website: selectedCompanyInfo.website || "",
        address: selectedCompanyInfo.address || "",
        city: selectedCompanyInfo.city || "",
        state: selectedCompanyInfo.state || "",
        country: selectedCompanyInfo.country || "India",
        pinCode: selectedCompanyInfo.pinCode || "",
        bankName: selectedCompanyInfo.bankName || "",
        accountHolder: selectedCompanyInfo.accountHolder || selectedCompanyInfo.name || "",
        accountNumber: selectedCompanyInfo.accountNumber || "",
        ifsc: selectedCompanyInfo.ifsc || "",
        branch: selectedCompanyInfo.branch || "",
        upiId: selectedCompanyInfo.upiId || "",
        gstNumber: selectedCompanyInfo.gstNumber || "",
        panNumber: selectedCompanyInfo.panNumber || "",
        registrationNumber: selectedCompanyInfo.registrationNumber || ""
      });
      // Only reset the logo preview if the user hasn't manually picked a new file
      if (!localLogoChanged) {
        setLogoPreview(selectedCompanyInfo.logo || "");
      }
    }
  }, [selectedCompanyInfo]);

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const rawDataUrl = reader.result;
      const applyLogo = (finalUrl) => {
        setLocalLogoChanged(true); // flag: user picked a new file, don't let parent re-render reset this
        setLogoPreview(finalUrl);
        handleChange("logo", finalUrl);
      };

      // Trim outer white/transparent margins so uploaded logos fill invoice headers cleanly
      if (typeof rawDataUrl === "string" && rawDataUrl.startsWith("data:image/") && !rawDataUrl.startsWith("data:image/svg")) {
        const img = new Image();
        img.onload = () => {
          try {
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            const ctx = c.getContext("2d");
            ctx.drawImage(img, 0, 0);
            const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
            let minX = width, minY = height, maxX = -1, maxY = -1;
            for (let y = 0; y < height; y += 1) {
              for (let x = 0; x < width; x += 1) {
                const i = (y * width + x) * 4;
                const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
                if (a > 12 && !(r > 246 && g > 246 && b > 246)) {
                  if (x < minX) minX = x;
                  if (y < minY) minY = y;
                  if (x > maxX) maxX = x;
                  if (y > maxY) maxY = y;
                }
              }
            }
            if (maxX >= minX && maxY >= minY) {
              const out = document.createElement("canvas");
              out.width = maxX - minX + 1;
              out.height = maxY - minY + 1;
              out.getContext("2d").drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
              applyLogo(out.toDataURL("image/png"));
              return;
            }
          } catch {
            // Fall back to untrimmed upload if canvas fails
          }
          applyLogo(rawDataUrl);
        };
        img.onerror = () => applyLogo(rawDataUrl);
        img.src = rawDataUrl;
      } else {
        applyLogo(rawDataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCompanyInfo) return;

    await handleAction("PUT", `/companies/${selectedCompanyInfo.id}`, formData);
    setLocalLogoChanged(false); // reset flag after save — server now has the logo
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  if (!selectedCompanyInfo) {
    return (
      <div className="radar-empty-state" style={{ padding: "40px 20px" }}>
        <span><ErpIcon name="building" /></span>
        <p>No company selected. Please select a company from the global switcher in the topbar.</p>
      </div>
    );
  }

  return (
    <div className="company-profile-workspace">
      {/* Title Header */}
      <div className="section-title-wrap" style={{ marginBottom: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <span className="radar-kicker">Active Company Profile</span>
            <h2><ErpIcon name="building" /> {selectedCompanyInfo.name} Profile</h2>
            <p className="section-sub">
              Manage company information, branding, banking details and tax credentials. Updates sync automatically across Overview and Invoicing.
            </p>
          </div>
          {savedSuccess ? (
            <span className="inv-badge badge-ok" style={{ fontSize: "13px", padding: "6px 12px" }}>
              <ErpIcon name="checkCircle" /> Saved & Synced Globally
            </span>
          ) : null}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="company-profile-form">
        {/* SECTION 1: Basic Information */}
        <div className="drawer-card-section" style={{ background: "#ffffff" }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="building" /></span>
            <h3>Basic Information</h3>
          </div>

          <div className="company-logo-upload-wrap">
            <div className="company-logo-preview">
              {logoPreview ? (
                <img src={logoPreview} alt="Company Logo" />
              ) : (
                <div className="logo-placeholder-icon"><ErpIcon name="building" /></div>
              )}
            </div>
            {isEditable ? (
              <div className="logo-upload-controls">
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <label className="btn-secondary" style={{ cursor: "pointer", display: "inline-block" }}>
                    <ErpIcon name="camera" /> Upload Company Logo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      style={{ display: "none" }}
                    />
                  </label>
                  {logoPreview ? (
                    <button
                      type="button"
                      className="filter-btn"
                      onClick={() => {
                        setLocalLogoChanged(true);
                        setLogoPreview("");
                        handleChange("logo", "");
                      }}
                    >
                      ↺ Reset to Default Logo
                    </button>
                  ) : null}
                </div>
                <small className="muted-copy">Recommended: PNG or SVG with transparent background (leave empty to use default crisp Edukkit logo).</small>
              </div>
            ) : null}
          </div>

          <div className="form-group-grid" style={{ marginTop: "16px" }}>
            <div className="form-group">
              <label>Company Name *</label>
              <input
                type="text"
                value={formData.name || ""}
                onChange={(e) => handleChange("name", e.target.value)}
                placeholder="Company Legal Name"
                required
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Business Entity Type *</label>
              <select
                value={formData.businessType || "Private Limited"}
                onChange={(e) => handleChange("businessType", e.target.value)}
                disabled={!isEditable}
              >
                <option value="Private Limited">Private Limited (Pvt Ltd)</option>
                <option value="Sole Proprietorship">Sole Proprietorship</option>
                <option value="Partnership Firm">Partnership Firm</option>
                <option value="Limited Liability Partnership">Limited Liability Partnership (LLP)</option>
                <option value="Public Limited">Public Limited</option>
              </select>
            </div>

            <div className="form-group full-width">
              <label>Company Overview / Tagline</label>
              <textarea
                rows={2}
                value={formData.description || ""}
                onChange={(e) => handleChange("description", e.target.value)}
                placeholder="Brief business summary or company tagline..."
                disabled={!isEditable}
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: Contact Information */}
        <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "16px" }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="phone" /></span>
            <h3>Contact Information</h3>
          </div>

          <div className="form-group-grid">
            <div className="form-group">
              <label>Official Email</label>
              <input
                type="email"
                value={formData.email || ""}
                onChange={(e) => handleChange("email", e.target.value)}
                placeholder="e.g. contact@jkenterprises.com"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Phone Number</label>
              <input
                type="text"
                value={formData.phone || ""}
                onChange={(e) => handleChange("phone", e.target.value)}
                placeholder="e.g. +91 9876543210"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Business Website</label>
              <input
                type="text"
                value={formData.website || ""}
                onChange={(e) => handleChange("website", e.target.value)}
                placeholder="e.g. https://jkenterprises.com"
                disabled={!isEditable}
              />
            </div>
          </div>
        </div>

        {/* SECTION 3: Address Information */}
        <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "16px" }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="pin" /></span>
            <h3>Registered Address</h3>
          </div>

          <div className="form-group-grid">
            <div className="form-group full-width">
              <label>Address Line</label>
              <input
                type="text"
                value={formData.address || ""}
                onChange={(e) => handleChange("address", e.target.value)}
                placeholder="Building name, Street name, Area..."
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>City</label>
              <input
                type="text"
                value={formData.city || ""}
                onChange={(e) => handleChange("city", e.target.value)}
                placeholder="e.g. Mumbai / Bangalore"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>State</label>
              <input
                type="text"
                value={formData.state || ""}
                onChange={(e) => handleChange("state", e.target.value)}
                placeholder="e.g. Maharashtra"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Country</label>
              <input
                type="text"
                value={formData.country || "India"}
                onChange={(e) => handleChange("country", e.target.value)}
                placeholder="India"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>PIN Code</label>
              <input
                type="text"
                value={formData.pinCode || ""}
                onChange={(e) => handleChange("pinCode", e.target.value)}
                placeholder="e.g. 400001"
                disabled={!isEditable}
              />
            </div>
          </div>
        </div>

        {/* SECTION 4: Bank Details */}
        <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "16px" }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="bank" /></span>
            <h3>Bank & Payment Settlement Details</h3>
          </div>

          <div className="form-group-grid">
            <div className="form-group">
              <label>Bank Name</label>
              <input
                type="text"
                value={formData.bankName || ""}
                onChange={(e) => handleChange("bankName", e.target.value)}
                placeholder="e.g. HDFC Bank"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Account Holder Name</label>
              <input
                type="text"
                value={formData.accountHolder || ""}
                onChange={(e) => handleChange("accountHolder", e.target.value)}
                placeholder="Account Holder Name"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Account Number</label>
              <input
                type="text"
                value={formData.accountNumber || ""}
                onChange={(e) => handleChange("accountNumber", e.target.value)}
                placeholder="e.g. 50100234567890"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>IFSC Code</label>
              <input
                type="text"
                value={formData.ifsc || ""}
                onChange={(e) => handleChange("ifsc", e.target.value)}
                placeholder="e.g. HDFC0001234"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Branch Name</label>
              <input
                type="text"
                value={formData.branch || ""}
                onChange={(e) => handleChange("branch", e.target.value)}
                placeholder="e.g. Main Branch"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>UPI ID</label>
              <input
                type="text"
                value={formData.upiId || ""}
                onChange={(e) => handleChange("upiId", e.target.value)}
                placeholder="e.g. jkenterprises@upi"
                disabled={!isEditable}
              />
            </div>
          </div>
        </div>

        {/* SECTION 5: Business & Tax Credentials (Optional) */}
        <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "16px" }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="history" /></span>
            <h3>Business Registration & Tax Credentials (Optional)</h3>
          </div>

          <div className="form-group-grid">
            <div className="form-group">
              <label>GST Number (GSTIN)</label>
              <input
                type="text"
                value={formData.gstNumber || ""}
                onChange={(e) => handleChange("gstNumber", e.target.value)}
                placeholder="e.g. 27AAAAA0000A1Z5"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>PAN Number</label>
              <input
                type="text"
                value={formData.panNumber || ""}
                onChange={(e) => handleChange("panNumber", e.target.value)}
                placeholder="e.g. ABCDE1234F"
                disabled={!isEditable}
              />
            </div>

            <div className="form-group">
              <label>Registration / CIN / Udyam No.</label>
              <input
                type="text"
                value={formData.registrationNumber || ""}
                onChange={(e) => handleChange("registrationNumber", e.target.value)}
                placeholder="e.g. U72900MH2026PTC123456"
                disabled={!isEditable}
              />
            </div>
          </div>
        </div>

        {/* Sticky Desktop Action Footer */}
        {isEditable ? (
          <div className="company-profile-sticky-footer">
            <button
              type="button"
              className="cancel-row-btn"
              onClick={() => {
                if (selectedCompanyInfo) {
                  setFormData({ ...selectedCompanyInfo });
                  setLogoPreview(selectedCompanyInfo.logo || "");
                }
              }}
            >
              Cancel
            </button>
            <button type="submit" className="save-row-btn">
              Save Company Profile
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
