from flask import Flask, request, jsonify
from flask_cors import CORS
import firebase_admin
from firebase_admin import credentials, db
from firebase_admin import auth

app = Flask(__name__)
CORS(app)

# 1. Initialize Firebase with YOUR Realtime Database URL
cred = credentials.Certificate("firebase-key.json")
firebase_admin.initialize_app(cred, {
     'databaseURL': 'https://vidyavahini-port-default-rtdb.firebaseio.com/'  
})

@app.route('/api/verify-user', methods=['POST'])
def verify_user():
    data = request.json
    uid = data.get('uid')
    
    if not uid:
        return jsonify({"error": "Missing UID"}), 400
        
    try:
        # Check Realtime Database for the user's role
        ref = db.reference(f'users/{uid}')
        user_data = ref.get()
        
        if user_data:
            print(f"User Found: {user_data}") # This helps us debug in the terminal
            return jsonify({
                "role": user_data.get('role'),
                "name": "Admin User"
            }), 200
        else:
            return jsonify({"error": "User role not found in database"}), 404
            
    except Exception as e:
        print(f"Error: {e}")
        return jsonify({"error": str(e)}), 500

# ... (your existing verify-user route is above here)

@app.route('/api/register', methods=['POST'])
def register_user():
    data = request.json
    email = data.get('email')
    password = data.get('password')
    role = data.get('role')
    name = data.get('name')
    approved = data.get('approved')
    
    # Specific fields based on role
    initials = data.get('initials')          # Only for teachers
    teaching_semester = data.get('teachingSemester')  # Only for teachers
    subjects_raw = data.get('subjects')      # Only for teachers
    usn = data.get('usn')                    # Only for students
    semester = data.get('semester')          # Only for students
    section = data.get('section')            # Only for students

    try:
        # 1. Create the user in Firebase Authentication
        user = auth.create_user(
            email=email,
            password=password,
            display_name=name
        )
        
        uid = user.uid

        # 2. Prepare the data to save in the Realtime Database
        if approved is None:
            approved = True if role == 'admin' else False
        elif isinstance(approved, str):
            approved = approved.lower() == 'true'

        user_data = {
            'role': role,
            'name': name,
            'email': email,
            'approved': bool(approved)
        }

        # Add the specific fields depending on what type of user it is
        if role == 'teacher':
            user_data['initials'] = initials
            if teaching_semester:
                user_data['teachingSemester'] = teaching_semester
            if subjects_raw:
                if isinstance(subjects_raw, list):
                    subjects = [s.strip() for s in subjects_raw if str(s).strip()]
                else:
                    subjects = [s.strip() for s in str(subjects_raw).split(',') if s.strip()]
                user_data['subjects'] = subjects
        elif role == 'student':
            user_data['usn'] = usn
            user_data['semester'] = semester
            user_data['section'] = section

        # 3. Save to Realtime Database inside the 'users' folder
        db.reference(f'users/{uid}').set(user_data)

        return jsonify({'success': True, 'message': f'Successfully registered {name} as {role}', 'uid': uid}), 201

    except Exception as e:
        print("Registration Error:", str(e))
        return jsonify({'success': False, 'error': str(e)}), 400

if __name__ == '__main__':
    app.run(debug=True, port=5000)
